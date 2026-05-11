import { useState, useCallback, useMemo } from 'react'
import { findPaths } from '../utils/graphSearch'

export default function usePathFinder(tables, maxPaths = 200) {
  const [paths,           setPaths]           = useState([])
  const [selectedPathIdx, setSelectedPathIdx] = useState(-1)
  const [pathCount,       setPathCount]       = useState(0)

  const highlightedTables = useMemo(() => {
    if (paths.length === 0) return new Set()
    const source = selectedPathIdx >= 0 ? [paths[selectedPathIdx]] : paths
    const tSet = new Set()
    for (const path of source) {
      if (!path) continue
      for (const node of path.nodes) tSet.add(node)
    }
    return tSet
  }, [paths, selectedPathIdx])

  const highlightedEdges = useMemo(() => {
    if (paths.length === 0) return new Set()
    const source = selectedPathIdx >= 0 ? [paths[selectedPathIdx]] : paths
    const eSet = new Set()
    for (const path of source) {
      if (!path) continue
      for (const edge of path.edges) eSet.add(edge.key)
    }
    return eSet
  }, [paths, selectedPathIdx])

  const search = useCallback((from, to, options = {}) => {
    const found = findPaths(tables, from, to, { ...options, maxPaths })
    setPaths(found)
    setSelectedPathIdx(-1)
    setPathCount(found.length)
    return found.length
  }, [tables, maxPaths])

  const selectPath = useCallback((idx) => {
    setSelectedPathIdx(prev => prev === idx ? -1 : idx)
  }, [])

  const reset = useCallback(() => {
    setPaths([])
    setSelectedPathIdx(-1)
    setPathCount(0)
  }, [])

  return {
    search, reset, selectPath,
    paths, selectedPathIdx,
    highlightedTables, highlightedEdges, pathCount,
  }
}
