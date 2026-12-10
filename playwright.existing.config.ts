import { defineConfig } from "@playwright/test";
import config from "./playwright.config";

// Use an already running frontend; this configuration never starts a service.
export default defineConfig({ ...config, webServer: undefined });
