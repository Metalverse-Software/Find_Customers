import { config } from "dotenv";
import { vi } from "vitest";

config({ path: ".env.test" });
// "server-only" throws outside a React Server environment; tests run server code directly.
vi.mock("server-only", () => ({}));
