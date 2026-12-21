// Usage: node scripts/free-port.mjs
// Prints a TCP port that is free on 127.0.0.1 right now.
import { createServer } from 'node:net';

const server = createServer();
server.on('error', (error) => {
  console.error(error.message);
  process.exit(1);
});
server.listen(0, '127.0.0.1', () => {
  const address = server.address();
  if (address === null || typeof address === 'string') {
    console.error('no port was assigned');
    process.exit(1);
  }
  const { port } = address;
  server.close(() => console.log(port));
});
