const { app } = require('electron')

app.whenReady().then(() => {
  const Database = require('better-sqlite3')
  const database = new Database(':memory:')
  const result = database.prepare('SELECT 1 AS value').get()
  database.close()
  console.log(JSON.stringify({ electron: process.versions.electron, modules: process.versions.modules, result }))
  app.exit(0)
}).catch((error) => {
  console.error(error)
  app.exit(1)
})
