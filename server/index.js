import { createApiServer } from "./app.js";

const port = Number(process.env.PORT) || 10000;
const host = "0.0.0.0";
const server = createApiServer();

server.listen(port, host, () => {
  console.log(`Houshyar Node API listening on ${host}:${port}`);
});

server.on("error", error => {
  console.error("Houshyar Node API failed to start:", error?.code || error?.name || "Error");
  process.exitCode = 1;
});
