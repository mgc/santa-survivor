import { preview } from 'vite'
const port = Number(process.env.PORT || 4210)
const server = await preview({ preview: { host: '127.0.0.1', port, strictPort: true } })
server.printUrls()
console.log('Practice: http://127.0.0.1:' + port + '/?practice')
