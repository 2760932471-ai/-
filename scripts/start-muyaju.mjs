// Server startup and the workbench retry button use the same provisioner.
import '../src/environment.js';
process.argv.push('--init-muyaju','--import-muyaju-models','--agent-browser');
await import('../src/server.js');
