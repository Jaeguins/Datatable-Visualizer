export default function Toolbar({ filePath, onFilePath, onLoad, onSave, canSave }) {
  return (
    <div className="toolbar">
      <input
        type="text"
        className="toolbar-path"
        value={filePath}
        onChange={e => onFilePath(e.target.value)}
        placeholder="캐시 파일을 선택하면 파일명이 표시됩니다"
        spellCheck={false}
      />
      <button className="toolbar-btn" onClick={onLoad}>열기</button>
      <button className="toolbar-btn" onClick={onSave} disabled={!canSave}>저장</button>
    </div>
  )
}
