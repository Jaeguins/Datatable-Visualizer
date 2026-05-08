import { useCallback } from 'react'

export default function useCacheFile({ onLoad, onError } = {}) {
  const loadFile = useCallback(async () => {
    try {
      const [handle] = await window.showOpenFilePicker({
        types: [{ description: 'Cache JSON', accept: { 'application/json': ['.json'] } }],
        multiple: false,
      })
      const file = await handle.getFile()
      const text = await file.text()
      const data = JSON.parse(text)
      onLoad?.(data, file.name)
    } catch (err) {
      if (err.name !== 'AbortError') {
        console.error('캐시 로드 실패:', err)
        onError?.(err)
      }
    }
  }, [onLoad, onError])

  const saveFile = useCallback((data, filename = 'cache.json') => {
    const json = JSON.stringify(data, null, 2)
    const blob = new Blob([json], { type: 'application/json' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = filename
    document.body.appendChild(a)
    a.click()
    document.body.removeChild(a)
    URL.revokeObjectURL(url)
  }, [])

  return { loadFile, saveFile }
}
