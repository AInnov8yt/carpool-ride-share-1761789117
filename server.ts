import express, { Request, Response, NextFunction } from 'express';
import http from 'http';
import WebSocket, { WebSocketServer } from 'ws';
import cors from 'cors';
import helmet from 'helmet';
import morgan from 'morgan';
import bodyParser from 'body-parser';
import jwt from 'jsonwebtoken';
import { UserRepository } from './repositories/UserRepository';
import { RideRepository } from './repositories/RideRepository';
import { MessageRepository } from './repositories/MessageRepository';
import { PaymentRepository } from './repositories/PaymentRepository';
import { AuthService } from './services/AuthService';
import { PaymentService } from './services/PaymentService';
import { GPSService } from './services/GPSService';
import { validateUserRegistration, validateLogin, validateRideCreation, validateMessage, validatePayment } from './middlewares/validation';
import { errorHandler } from './middlewares/errorHandler';
import { authenticateJWT } from './middlewares/authenticateJWT';
import { RateLimiter } from './middlewares/RateLimiter';

const app = express();
const server = http.createServer(app);
const wss = new WebSocketServer({ server, path: '/ws' });

app.use(helmet());
app.use(cors());
app.use(morgan('combined'));
app.use(bodyParser.json({ limit: '10mb' }));
app.use(bodyParser.urlencoded({ extended: true }));

// Rate limiter middleware to prevent abuse
const rateLimiter = new RateLimiter({ windowMs: 60 * 1000, maxRequests: 100 });

// Initialize repositories and services
const userRepository = new UserRepository();
const rideRepository = new RideRepository();
const messageRepository = new MessageRepository();
const paymentRepository = new PaymentRepository();

const authService = new AuthService(userRepository);
const paymentService = new PaymentService(paymentRepository);
const gpsService = new GPSService();

// Middleware to attach user info to request if authenticated
app.use(authenticateJWT(authService));

// --- User Authentication Routes ---

app.post('/api/register', rateLimiter.limit, validateUserRegistration, async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { username, email, password } = req.body;
    const user = await authService.registerUser(username, email, password);
    res.status(201).json({ userId: user.id, message: 'User registered successfully' });
  } catch (err) {
    next(err);
  }
});

app.post('/api/login', rateLimiter.limit, validateLogin, async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { email, password } = req.body;
    const token = await authService.loginUser(email, password);
    res.json({ token });
  } catch (err) {
    next(err);
  }
});

app.post('/api/logout', authenticateJWT(authService), async (req: Request, res: Response, next: NextFunction) => {
  try {
    const userId = req.user?.id;
    if (userId) {
      await authService.logoutUser(userId);
      res.json({ message: 'Logged out successfully' });
    } else {
      res.status(401).json({ error: 'Unauthorized' });
    }
  } catch (err) {
    next(err);
  }
});

// --- User Profile Management ---

app.get('/api/users/me', authenticateJWT(authService), async (req: Request, res: Response, next: NextFunction) => {
  try {
    const userId = req.user?.id;
    if (!userId) return res.status(401).json({ error: 'Unauthorized' });
    const user = await userRepository.findById(userId);
    if (!user) return res.status(404).json({ error: 'User not found' });
    res.json(user);
  } catch (err) {
    next(err);
  }
});

app.put('/api/users/me', authenticateJWT(authService), async (req: Request, res: Response, next: NextFunction) => {
  try {
    const userId = req.user?.id;
    if (!userId) return res.status(401).json({ error: 'Unauthorized' });
    const updates = req.body;
    const updatedUser = await userRepository.update(userId, updates);
    res.json(updatedUser);
  } catch (err) {
    next(err);
  }
});

// --- Ride Management ---

app.post('/api/rides', authenticateJWT(authService), validateRideCreation, async (req: Request, res: Response, next: NextFunction) => {
  try {
    const userId = req.user?.id;
    if (!userId) return res.status(401).json({ error: 'Unauthorized' });
    const rideData = req.body;
    const ride = await rideRepository.create({ ...rideData, driverId: userId });
    res.status(201).json(ride);
  } catch (err) {
    next(err);
  }
});

app.get('/api/rides', authenticateJWT(authService), async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { location, destination, time, page = 1, limit = 20 } = req.query;
    const filters = {
      location: location as string | undefined,
      destination: destination as string | undefined,
      time: time ? new Date(time as string) : undefined,
    };
    const rides = await rideRepository.search(filters, Number(page), Number(limit));
    res.json(rides);
  } catch (err) {
    next(err);
  }
});

app.get('/api/rides/:rideId', authenticateJWT(authService), async (req: Request, res: Response, next: NextFunction) => {
  try {
    const rideId = req.params.rideId;
    const ride = await rideRepository.findById(rideId);
    if (!ride) return res.status(404).json({ error: 'Ride not found' });
    res.json(ride);
  } catch (err) {
    next(err);
  }
});

app.post('/api/rides/:rideId/join', authenticateJWT(authService), async (req: Request, res: Response, next: NextFunction) => {
  try {
    const rideId = req.params.rideId;
    const userId = req.user?.id;
    if (!userId) return res.status(401).json({ error: 'Unauthorized' });
    const ride = await rideRepository.findById(rideId);
    if (!ride) return res.status(404).json({ error: 'Ride not found' });
    const joined = await rideRepository.addPassenger(rideId, userId);
    if (!joined) return res.status(400).json({ error: 'Unable to join ride' });
    res.json({ message: 'Joined ride successfully' });
  } catch (err) {
    next(err);
  }
});

app.post('/api/rides/:rideId/leave', authenticateJWT(authService), async (req: Request, res: Response, next: NextFunction) => {
  try {
    const rideId = req.params.rideId;
    const userId = req.user?.id;
    if (!userId) return res.status(401).json({ error: 'Unauthorized' });
    const left = await rideRepository.removePassenger(rideId, userId);
    if (!left) return res.status(400).json({ error: 'Unable to leave ride' });
    res.json({ message: 'Left ride successfully' });
  } catch (err) {
    next(err);
  }
});

// --- Real-time Ride Tracking via WebSocket ---

interface WSClient {
  userId: string;
  ws: WebSocket;
  subscribedRideId?: string;
}

const clients = new Map<WebSocket, WSClient>();

wss.on('connection', (ws: WebSocket, req) => {
  // Authenticate connection via token query param or header
  const params = new URLSearchParams(req.url?.split('?')[1]);
  const token = params.get('token');
  if (!token) {
    ws.close(1008, 'Authentication token required');
    return;
  }
  let userId: string;
  try {
    const payload = jwt.verify(token, authService.getJWTSecret()) as { id: string };
    userId = payload.id;
  } catch {
    ws.close(1008, 'Invalid authentication token');
    return;
  }

  const client: WSClient = { userId, ws };
  clients.set(ws, client);

  ws.on('message', async (data) => {
    try {
      const message = JSON.parse(data.toString());
      switch (message.type) {
        case 'subscribeRide':
          if (typeof message.rideId === 'string') {
            client.subscribedRideId = message.rideId;
            ws.send(JSON.stringify({ type: 'subscribed', rideId: message.rideId }));
          }
          break;
        case 'unsubscribeRide':
          client.subscribedRideId = undefined;
          ws.send(JSON.stringify({ type: 'unsubscribed' }));
          break;
        case 'sendMessage':
          if (message.rideId && message.content) {
            const savedMessage = await messageRepository.create({
              rideId: message.rideId,
              senderId: client.userId,
              content: message.content,
              timestamp: new Date(),
            });
            broadcastToRide(message.rideId, {
              type: 'newMessage',
              message: savedMessage,
            });
          }
          break;
        case 'updateLocation':
          if (message.rideId && message.location) {
            // Validate location format
            const { latitude, longitude } = message.location;
            if (typeof latitude === 'number' && typeof longitude === 'number') {
              await rideRepository.updateDriverLocation(message.rideId, client.userId, { latitude, longitude });
              broadcastToRide(message.rideId, {
                type: 'locationUpdate',
                userId: client.userId,
                location: { latitude, longitude },
                timestamp: new Date(),
              });
            }
          }
          break;
        default:
          ws.send(JSON.stringify({ type: 'error', message: 'Unknown message type' }));
      }
    } catch (err) {
      ws.send(JSON.stringify({ type: 'error', message: 'Invalid message format' }));
    }
  });

  ws.on('close', () => {
    clients.delete(ws);
  });
});

function broadcastToRide(rideId: string, data: any) {
  for (const client of clients.values()) {
    if (client.subscribedRideId === rideId) {
      client.ws.send(JSON.stringify(data));
    }
  }
}

// --- Messaging REST API (for history and offline access) ---

app.get('/api/rides/:rideId/messages', authenticateJWT(authService), async (req: Request, res: Response, next: NextFunction) => {
  try {
    const rideId = req.params.rideId;
    const messages = await messageRepository.findByRideId(rideId);
    res.json(messages);
  } catch (err) {
    next(err);
  }
});

// --- Payment Processing ---

app.post('/api/payments', authenticateJWT(authService), validatePayment, async (req: Request, res: Response, next: NextFunction) => {
  try {
    const userId = req.user?.id;
    if (!userId) return res.status(401).json({ error: 'Unauthorized' });
    const paymentData = req.body;
    const paymentResult = await paymentService.processPayment(userId, paymentData);
    res.json(paymentResult);
  } catch (err) {
    next(err);
  }
});

app.get('/api/payments/:paymentId', authenticateJWT(authService), async (req: Request, res: Response, next: NextFunction) => {
  try {
    const paymentId = req.params.paymentId;
    const payment = await paymentRepository.findById(paymentId);
    if (!payment) return res.status(404).json({ error: 'Payment not found' });
    res.json(payment);
  } catch (err) {
    next(err);
  }
});

// --- Admin Dashboard APIs (secured with role check middleware) ---

import { authorizeRole } from './middlewares/authorizeRole';

app.get('/api/admin/users', authenticateJWT(authService), authorizeRole('admin'), async (req: Request, res: Response, next: NextFunction) => {
  try {
    const users = await userRepository.findAll();
    res.json(users);
  } catch (err) {
    next(err);
  }
});

app.get('/api/admin/reports', authenticateJWT(authService), authorizeRole('admin'), async (req: Request, res: Response, next: NextFunction) => {
  try {
    // Placeholder for user reports and content moderation data
    const reports = await userRepository.getUserReports();
    res.json(reports);
  } catch (err) {
    next(err);
  }
});

// --- Health Check ---

app.get('/health', (req: Request, res: Response) => {
  res.json({ status: 'ok', timestamp: new Date().toISOString() });
});

// --- Error Handling Middleware ---

app.use(errorHandler);

// --- Start Server ---

const PORT = process.env.PORT || 8080;

server.listen(PORT, () => {
  console.log(`Server listening on port ${PORT}`);
});