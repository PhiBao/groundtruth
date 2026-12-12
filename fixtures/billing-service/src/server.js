import { createApp } from "./app.js";

const port = Number(process.env.PORT ?? 4001);
const app = createApp();
app.listen({ port, host: "0.0.0.0" }).then(() => {
  console.log(`billing-service listening on http://localhost:${port}`);
});
