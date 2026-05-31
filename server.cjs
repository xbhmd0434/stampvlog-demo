const { startServer } = require("./server/app.cjs");

startServer().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
