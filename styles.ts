import { Platform, Dimensions, PixelRatio } from 'react-native';

type ColorScheme = 'light' | 'dark';

interface Colors {
  primary: string;
  primaryVariant: string;
  secondary: string;
  secondaryVariant: string;
  background: string;
  surface: string;
  error: string;
  textPrimary: string;
  textSecondary: string;
  disabled: string;
  placeholder: string;
  backdrop: string;
  notification: string;
  success: string;
  warning: string;
}

interface Typography {
  fontFamily: string;
  fontSizeSmall: number;
  fontSizeMedium: number;
  fontSizeLarge: number;
  fontWeightLight: '300' | '400' | '500' | '700';
  fontWeightRegular: '300' | '400' | '500' | '700';
  fontWeightBold: '300' | '400' | '500' | '700';
  lineHeightSmall: number;
  lineHeightMedium: number;
  lineHeightLarge: number;
}

interface Spacing {
  tiny: number;
  small: number;
  medium: number;
  large: number;
  xlarge: number;
}

interface BorderRadius {
  small: number;
  medium: number;
  large: number;
}

interface Shadows {
  elevation1: object;
  elevation2: object;
  elevation3: object;
}

interface Theme {
  colors: Colors;
  typography: Typography;
  spacing: Spacing;
  borderRadius: BorderRadius;
  shadows: Shadows;
}

const { width: SCREEN_WIDTH, height: SCREEN_HEIGHT } = Dimensions.get('window');

// Guideline sizes are based on standard ~5" screen mobile device
const guidelineBaseWidth = 350;
const guidelineBaseHeight = 680;

const scale = (size: number) => (SCREEN_WIDTH / guidelineBaseWidth) * size;
const verticalScale = (size: number) => (SCREEN_HEIGHT / guidelineBaseHeight) * size;
const moderateScale = (size: number, factor = 0.5) => size + (scale(size) - size) * factor;

const isIOS = Platform.OS === 'ios';
const isAndroid = Platform.OS === 'android';

const lightColors: Colors = {
  primary: '#1976D2',
  primaryVariant: '#004BA0',
  secondary: '#FFC107',
  secondaryVariant: '#FFA000',
  background: '#FFFFFF',
  surface: '#FFFFFF',
  error: '#B00020',
  textPrimary: '#212121',
  textSecondary: '#757575',
  disabled: '#BDBDBD',
  placeholder: '#9E9E9E',
  backdrop: 'rgba(0,0,0,0.5)',
  notification: '#F50057',
  success: '#4CAF50',
  warning: '#FF9800',
};

const darkColors: Colors = {
  primary: '#90CAF9',
  primaryVariant: '#42A5F5',
  secondary: '#FFD54F',
  secondaryVariant: '#FFB300',
  background: '#121212',
  surface: '#1E1E1E',
  error: '#CF6679',
  textPrimary: '#FFFFFF',
  textSecondary: '#BDBDBD',
  disabled: '#616161',
  placeholder: '#757575',
  backdrop: 'rgba(0,0,0,0.7)',
  notification: '#FF4081',
  success: '#81C784',
  warning: '#FFB74D',
};

const typography: Typography = {
  fontFamily: isIOS ? 'System' : 'Roboto',
  fontSizeSmall: moderateScale(12),
  fontSizeMedium: moderateScale(16),
  fontSizeLarge: moderateScale(20),
  fontWeightLight: '300',
  fontWeightRegular: '400',
  fontWeightBold: '700',
  lineHeightSmall: moderateScale(18),
  lineHeightMedium: moderateScale(24),
  lineHeightLarge: moderateScale(28),
};

const spacing: Spacing = {
  tiny: moderateScale(4),
  small: moderateScale(8),
  medium: moderateScale(16),
  large: moderateScale(24),
  xlarge: moderateScale(32),
};

const borderRadius: BorderRadius = {
  small: 4,
  medium: 8,
  large: 16,
};

const shadows: Shadows = {
  elevation1: isAndroid
    ? { elevation: 1 }
    : {
        shadowColor: '#000',
        shadowOffset: { width: 0, height: 1 },
        shadowOpacity: 0.18,
        shadowRadius: 1.0,
      },
  elevation2: isAndroid
    ? { elevation: 2 }
    : {
        shadowColor: '#000',
        shadowOffset: { width: 0, height: 2 },
        shadowOpacity: 0.2,
        shadowRadius: 1.41,
      },
  elevation3: isAndroid
    ? { elevation: 3 }
    : {
        shadowColor: '#000',
        shadowOffset: { width: 0, height: 3 },
        shadowOpacity: 0.27,
        shadowRadius: 4.65,
      },
};

class StyleManager {
  private static instance: StyleManager;
  private currentScheme: ColorScheme;
  private themes: Record<ColorScheme, Theme>;

  private constructor() {
    this.currentScheme = 'light';
    this.themes = {
      light: {
        colors: lightColors,
        typography,
        spacing,
        borderRadius,
        shadows,
      },
      dark: {
        colors: darkColors,
        typography,
        spacing,
        borderRadius,
        shadows,
      },
    };
  }

  public static getInstance(): StyleManager {
    if (!StyleManager.instance) {
      StyleManager.instance = new StyleManager();
    }
    return StyleManager.instance;
  }

  public setColorScheme(scheme: ColorScheme): void {
    if (scheme !== 'light' && scheme !== 'dark') {
      throw new Error(`Unsupported color scheme: ${scheme}`);
    }
    this.currentScheme = scheme;
  }

  public getTheme(): Theme {
    return this.themes[this.currentScheme];
  }

  public getColors(): Colors {
    return this.getTheme().colors;
  }

  public getTypography(): Typography {
    return this.getTheme().typography;
  }

  public getSpacing(): Spacing {
    return this.getTheme().spacing;
  }

  public getBorderRadius(): BorderRadius {
    return this.getTheme().borderRadius;
  }

  public getShadows(): Shadows {
    return this.getTheme().shadows;
  }

  // Responsive utility for font scaling based on user accessibility settings
  public scaleFont(size: number): number {
    return moderateScale(size);
  }

  // Responsive utility for spacing scaling
  public scaleSpacing(size: number): number {
    return moderateScale(size);
  }
}

const styleManager = StyleManager.getInstance();

export {
  styleManager,
  ColorScheme,
  Colors,
  Typography,
  Spacing,
  BorderRadius,
  Shadows,
  Theme,
  scale,
  verticalScale,
  moderateScale,
};