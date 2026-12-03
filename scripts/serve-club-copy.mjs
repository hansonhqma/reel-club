import http from "node:http"
import fs from "node:fs"
import Database from "better-sqlite3"

const sourcePath = "/data/club.db"
const copyPath = "/tmp/club-copy.db"
const secret = "/copy-db-7f3a9c2e1b"

const source = new Database(sourcePath, { readonly: true, fileMustExist: true })
await source.backup(copyPath)
source.close()

const port = Number(process.env.PORT || 8080)
http
  .createServer((req, res) => {
    if (req.url === "/healthz") {
      res.writeHead(200, { "content-type": "text/plain" })
      res.end("ok")
      return
    }
    if (req.url === secret) {
      const data = fs.readFileSync(copyPath)
      res.writeHead(200, {
        "content-type": "application/octet-stream",
        "content-length": data.length,
      })
      res.end(data)
      return
    }
    res.writeHead(404)
    res.end()
  })
  .listen(port)
