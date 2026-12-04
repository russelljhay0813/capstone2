
import "dotenv/config";

const apiBase =
  process.env.EXPO_PUBLIC_API_BASE ||
  process.env.API_BASE ||
  "http://localhost:4000";

if (process.env.EAS_BUILD_PROFILE && !/^https:\/\//i.test(apiBase)) {
  throw new Error(
    "Set EXPO_PUBLIC_API_BASE to the deployed HTTPS PIAT API URL before creating an EAS build.",
  );
}

export default {
  expo: {
    name: "PIAT Attendance",
    slug: "piat-attendance-mobile",
    scheme: "piatattendance",
    version: "1.0.0",
    icon: "./assets/icon.png",
    plugins: [
      "expo-asset",
      "expo-font",
      "expo-router",
      "expo-secure-store",
      "expo-splash-screen",
      "expo-sqlite",
      "expo-status-bar",
    ],
    splash: {
      image: "./assets/splash.png",
      resizeMode: "contain",
      backgroundColor: "#ffffff",
    },
    platforms: ["ios", "android", "web"],
    ios: {
      bundleIdentifier: "com.piat.attendance",
      buildNumber: "1",
      supportsTablet: false,
      infoPlist: {
        CFBundleDisplayName: "PIAT Attendance",
      },
    },
    android: {
      package: "com.piat.attendance",
      versionCode: 1,
      adaptiveIcon: {
        foregroundImage: "./assets/adaptive-icon.png",
        backgroundColor: "#ffffff",
      },
    },
    extra: {
      API_BASE: apiBase,
      eas: {
        projectId: "fb73fd30-f356-4974-b5a3-bf6deb943f9a",
      },
    },
  },
};
