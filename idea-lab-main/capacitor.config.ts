import type { CapacitorConfig } from "@capacitor/cli";

const config: CapacitorConfig = {
  // Cannot be changed after the first upload to a store.
  appId: "com.neeshglobal.app",
  appName: "Neesh",
  webDir: "dist-app",
  backgroundColor: "#F5F5F5",
  plugins: {
    // Dark icons on the light page, drawn edge to edge with the page keeping clear of the bars.
    SystemBars: { style: "LIGHT", insetsHandling: "css", initialViewportFitValueHint: "cover" },
    PushNotifications: { presentationOptions: ["badge", "sound", "alert"] },
  },
};

export default config;
