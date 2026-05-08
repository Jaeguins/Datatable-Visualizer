import { useState, useCallback } from 'react'
import { findPaths } from '../utils/graphSearch'

export default function usePathFinder(tables, maxPaths = 50) {
  const [highlightedTables, setHighlightedTables] = useState(new Set())
  const [highlightedEdges,  setHighlightedEdges]  = useState(new Set())
  const [pathCount,         setPathCount]          = useState(0)

  const search = useCallback((from, to, options = {}) => {
    const paths = findPaths(tables, from, to, { ...options, maxPaths })

    const tSet = new Set()
    const eSet = new Set()
    for (const { nodes, edges } of paths) {
      for (const node of nodes) tSet.add(node)
      for (const edge of edges) eSet.add(edge.key)
    }

    setHighlightedTables(tSet)
    setHighlightedEdges(eSet)
    setPathCount(paths.length)
    return paths.length
  }, [tables, maxPaths])

  const reset = useCallback(() => {
    setHighlightedTables(new Set())
    setHighlightedEdges(new Set())
    setPathCount(0)
  }, [])

  return { search, reset, highlightedTables, highlightedEdges, pathCount }
}
