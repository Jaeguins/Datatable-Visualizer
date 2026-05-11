import { useState, useCallback, useMemo, useEffect } from 'react'
import Toolbar from './components/Toolbar'
import Canvas from './components/Canvas'
import ChecklistPanel from './components/ChecklistPanel'
import PathFinder from './components/PathFinder'
import useCacheFile from './hooks/useCacheFile'
import usePathFinder from './hooks/usePathFinder'
import { autoLayout, needsAutoLayout } from './utils/autoLayout'
import { analyzeXlsxFiles } from './utils/xlsxAnalyzer'

export default function App() {
  const [cacheData,           setCacheData]           = useState(null)
  const [xlsxDir,             setXlsxDir]             = useState(() => localStorage.getItem('xlsxDir') ?? '')
  const [isConverting,        setIsConverting]        = useState(false)
  const [convertProgress,     setConvertProgress]     = useState({ current: 0, total: 0, label: '' })
  const [filePath,            setFilePath]            = useState(() => localStorage.getItem('lastCacheFile') ?? '')
  const [viewport,            setViewport]            = useState({ x: 0, y: 0, scale: 1.0 })
  const [visual,              setVisual]              = useState({})
  const [selectedTables,      setSelectedTables]      = useState(new Set())
  const [checklist,           setChecklist]           = useState([])
  const [checklistDock,       setChecklistDock]       = useState('bottom')
  const [checklistSize,       setChecklistSize]       = useState(200)
  const [checklistShowHidden, setChecklistShowHidden] = useState(false)
  const [selectedTags,        setSelectedTags]        = useState(new Set())
  const [pfResetKey,          setPfResetKey]          = useState(0)

  const tables   = cacheData?.tables ?? {}
  const maxPaths = cacheData?.viewerState?.pathFinderMaxPaths ?? 200

  // 로드된 테이블의 모든 컬럼 attributes에서 고유 해시태그 키 수집
  const availableTags = useMemo(() => {
    const tags = new Set()
    for (const table of Object.values(tables)) {
      for (const col of table.columns ?? []) {
        for (const key of Object.keys(col.attributes ?? {})) {
          tags.add(key)
        }
      }
    }
    return [...tags].sort()
  }, [tables])

  // 태그 필터 적용: 선택된 태그를 모두 가진 컬럼만 남기고, FK도 해당 컬럼 기준으로 필터
  const filteredTables = useMemo(() => {
    if (selectedTags.size === 0) return tables
    const tagList = [...selectedTags]
    const result = {}
    for (const [name, table] of Object.entries(tables)) {
      const filteredCols = (table.columns ?? []).filter(col => {
        const attrs = col.attributes ?? {}
        return tagList.every(tag => tag in attrs)
      })
      const colNameSet = new Set(filteredCols.map(c => c.name))
      const filteredFKs = (table.foreignKeys ?? []).filter(fk => colNameSet.has(fk.column))
      result[name] = { ...table, columns: filteredCols, foreignKeys: filteredFKs }
    }
    return result
  }, [tables, selectedTags])

  const {
    search: pfSearch, reset: pfReset, selectPath: pfSelectPath,
    paths: pfPaths, selectedPathIdx: pfSelectedPathIdx,
    highlightedTables, highlightedEdges, pathCount,
  } = usePathFinder(filteredTables, maxPaths)

  const pathSteps = useMemo(() => {
    if (pfSelectedPathIdx < 0 || !pfPaths[pfSelectedPathIdx]) return new Map()
    return new Map(pfPaths[pfSelectedPathIdx].nodes.map((n, i) => [n, i + 1]))
  }, [pfPaths, pfSelectedPathIdx])

  const handleTagToggle = useCallback((tag) => {
    setSelectedTags(prev => {
      const next = new Set(prev)
      next.has(tag) ? next.delete(tag) : next.add(tag)
      return next
    })
    pfReset()
    setPfResetKey(k => k + 1)
  }, [pfReset])

  const handleLoad = useCallback((data, name) => {
    setCacheData(data)
    setFilePath(name)
    setChecklist(data.checklist ?? [])
    setSelectedTags(new Set())
    setPfResetKey(k => k + 1)

    const vs = data.viewerState ?? {}
    setViewport(vs.viewport              ?? { x: 0, y: 0, scale: 1.0 })
    setChecklistDock(vs.checklistDock    ?? 'bottom')
    setChecklistSize(vs.checklistSize    ?? 200)
    setChecklistShowHidden(vs.checklistShowHidden ?? false)

    const rawVisual = data.visual ?? {}
    setVisual(needsAutoLayout(rawVisual)
      ? autoLayout(data.tables ?? {}, rawVisual)
      : rawVisual
    )

    localStorage.setItem('lastCacheFile', name)
    pfReset()
  }, [pfReset])

  const handleXlsxDirChange = useCallback((v) => {
    setXlsxDir(v)
  }, [])

  const handleConvert = useCallback(async (files) => {
    if (!files || files.length === 0) {
      alert('선택된 폴더에 .xlsx 파일이 없습니다.')
      return
    }
    const xlsxCount = [...files].filter(f => /\.xlsx$/i.test(f.name)).length
    setIsConverting(true)
    setConvertProgress({ current: 0, total: xlsxCount, label: '' })
    try {
      const cache = await analyzeXlsxFiles(files, {
        onProgress: (current, total, label) => setConvertProgress({ current, total, label }),
      })
      const blob  = new Blob([JSON.stringify(cache, null, 2)], { type: 'application/json' })
      const url   = URL.createObjectURL(blob)
      const a     = Object.assign(document.createElement('a'), { href: url, download: 'cache.json' })
      document.body.appendChild(a)
      a.click()
      document.body.removeChild(a)
      URL.revokeObjectURL(url)
    } catch (e) {
      console.error('변환 실패:', e)
      alert(`변환 실패: ${e.message}`)
    } finally {
      setIsConverting(false)
      setConvertProgress({ current: 0, total: 0, label: '' })
    }
  }, [])

  const { loadFile, saveFile } = useCacheFile({ onLoad: handleLoad })

  const handleSave = useCallback(() => {
    if (!cacheData) return
    const out = {
      ...cacheData,
      visual,
      checklist,
      viewerState: {
        ...(cacheData.viewerState ?? {}),
        viewport,
        checklistDock,
        checklistSize,
        checklistShowHidden,
      },
    }
    saveFile(out, filePath || 'cache.json')
  }, [cacheData, visual, checklist, viewport, checklistDock, checklistSize, checklistShowHidden, filePath, saveFile])

  const handleToggleItem = useCallback((id) => {
    setChecklist(prev => prev.map(item =>
      item.id === id ? { ...item, hidden: !item.hidden } : item
    ))
  }, [])

  return (
    <div className="app">
      <Toolbar
        xlsxDir={xlsxDir}
        onXlsxDir={handleXlsxDirChange}
        isConverting={isConverting}
        convertProgress={convertProgress}
        onConvert={handleConvert}
        filePath={filePath}
        onFilePath={setFilePath}
        onLoad={loadFile}
        onSave={handleSave}
        canSave={!!cacheData}
      />
      <div className={`workspace workspace--${checklistDock}`}>
        <div className="canvas-area">
          {!cacheData ? (
            <div className="empty-hint">캐시 파일을 열어주세요</div>
          ) : (
            <>
              <Canvas
                tables={filteredTables}
                visual={visual}
                viewport={viewport}
                selectedTables={selectedTables}
                highlightedTables={highlightedTables}
                highlightedEdges={highlightedEdges}
                pathSteps={pathSteps}
                setVisual={setVisual}
                setSelectedTables={setSelectedTables}
                setViewport={setViewport}
              />
              <PathFinder
                tableNames={Object.keys(tables)}
                availableTags={availableTags}
                selectedTags={selectedTags}
                onTagToggle={handleTagToggle}
                resetKey={pfResetKey}
                maxPaths={maxPaths}
                pathCount={pathCount}
                paths={pfPaths}
                selectedPathIdx={pfSelectedPathIdx}
                onSearch={pfSearch}
                onReset={pfReset}
                onSelectPath={pfSelectPath}
              />
            </>
          )}
        </div>
        {cacheData && (
          <ChecklistPanel
            dock={checklistDock}
            size={checklistSize}
            checklist={checklist}
            showHidden={checklistShowHidden}
            onDockChange={setChecklistDock}
            onSizeChange={setChecklistSize}
            onToggleHidden={() => setChecklistShowHidden(v => !v)}
            onToggleItem={handleToggleItem}
          />
        )}
      </div>
    </div>
  )
}
