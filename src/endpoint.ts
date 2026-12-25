// Loopback defaults shared by the Node server and its integration tests.
// Leave 4188 free for the playable prototype.
export const port = Number(process.env.PORT || 4189)
export const url = 'http://127.0.0.1:' + port + '/'
