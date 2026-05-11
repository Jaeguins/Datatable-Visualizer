import { useRef, useEffect } from 'react'

export default function Toolbar({
  xlsxDir, onXlsxDir, isConverting, convertProgress, onConvert,
  filePath, onFilePath, onLoad, onSave, canSave,
}) {
  const dirInputRef = useRef(null)

  // webkitdirectory 는 표준 React prop 이 아니라 ref 로 DOM에 직접 설정
  useEffect(() => {
    if (dirInputRef.current) dirInputRef.current.setAttribute('webkitdirectory', '')
  }, [])

  function handleDirInput(e) {
    const files = [...(e.target.files ?? [])]
    if (files.length === 0) return
    const folder = files[0].webkitRelativePath.split('/')[0]
    onXlsxDir(folder)
    localStorage.setItem('xlsxDir', folder)
    onConvert(files.filter(f => /\.xlsx$/i.test(f.name)))
    e.target.value = ''
  }

  async function handleConvert() {
    if (window.showDirectoryPicker) {
      try {
        const dir = await window.showDirectoryPicker({ mode: 'read' })
        onXlsxDir(dir.name)
        localStorage.setItem('xlsxDir', dir.name)
        const files = []
        for await (const [, handle] of dir.entries()) {
          if (handle.kind === 'file' && /\.xlsx$/i.test(handle.name))
            files.push(await handle.getFile())
        }
        onConvert(files)
        return
      } catch (err) {
        if (err.name === 'AbortError') return
        // showDirectoryPicker 미지원 환경 → fallback
      }
    }
    dirInputRef.current?.click()
  }

  return (
    <div className="toolbar">
      <div className="toolbar-row">
        <span className="toolbar-label">xlsx 폴더</span>
        <input
          type="text"
          className="toolbar-path"
          value={xlsxDir}
          onChange={e => { onXlsxDir(e.target.value); localStorage.setItem('xlsxDir', e.target.value) }}
          placeholder="폴더를 선택하면 이름이 표시됩니다"
          spellCheck={false}
        />
        <button
          className="toolbar-btn toolbar-btn--primary"
          onClick={handleConvert}
          disabled={isConverting}
        >
          {isConverting && convertProgress?.total > 0
            ? `변환 중... (${convertProgress.current}/${convertProgress.total})`
            : isConverting ? '변환 중...' : '변환'}
        </button>
        <input ref={dirInputRef} type="file" style={{ display: 'none' }} onChange={handleDirInput} />
      </div>
      {isConverting && convertProgress?.total > 0 && (
        <div className="toolbar-progress">
          <progress value={convertProgress.current} max={convertProgress.total} />
          <span className="toolbar-progress-label">{convertProgress.label}</span>
        </div>
      )}
      <div className="toolbar-row">
        <span className="toolbar-label">캐시 JSON</span>
        <input
          type="text"
          className="toolbar-path"
          value={filePath}
          onChange={e => onFilePath(e.target.value)}
          placeholder="캐시 파일을 열면 파일명이 표시됩니다"
          spellCheck={false}
        />
        <button className="toolbar-btn" onClick={onLoad}>열기</button>
        <button className="toolbar-btn" onClick={onSave} disabled={!canSave}>저장</button>
      </div>
    </div>
  )
}
