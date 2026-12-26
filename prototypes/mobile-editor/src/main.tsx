import { createRoot } from 'react-dom/client'
import { useEffect, useState } from 'react'
import { Editor, type Asset } from './Editor'

function App() {
  const [assets, setAssets] = useState<Asset[] | null>(null)
  useEffect(() => {
    void fetch('/fixtures/manifest.json').then((r) => r.json()).then(setAssets)
  }, [])
  return assets ? <Editor assets={assets} /> : <p>Run `pnpm fixtures` first…</p>
}
createRoot(document.getElementById('root')!).render(<App />)
