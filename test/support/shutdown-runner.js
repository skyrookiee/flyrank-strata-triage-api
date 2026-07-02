require('reflect-metadata');

const { bootstrap } = require('../../dist/main.js');

void bootstrap().then(() => {
  process.stdin.once('data', () => {
    process.emit('SIGTERM', 'SIGTERM');
  });
});
