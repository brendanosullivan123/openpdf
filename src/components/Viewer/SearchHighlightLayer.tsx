import type { SearchMatch } from '@shared/types'

interface Props {
  pageIndex: number
  matches: SearchMatch[]
  currentMatchIndex: number
  pageWidthPt: number
  pageHeightPt: number
  scale: number
}

export function SearchHighlightLayer({ pageIndex, matches, currentMatchIndex, pageWidthPt, pageHeightPt, scale }: Props) {
  const svgW = pageWidthPt * scale
  const svgH = pageHeightPt * scale

  const pageMatches = matches
    .map((m, i) => ({ match: m, globalIndex: i }))
    .filter(({ match }) => match.pageIndex === pageIndex)

  if (pageMatches.length === 0) return null

  return (
    <svg
      style={{ position: 'absolute', top: 0, left: 0, width: svgW, height: svgH, pointerEvents: 'none', zIndex: 15 }}
      viewBox={`0 0 ${svgW} ${svgH}`}
    >
      {pageMatches.map(({ match, globalIndex }) =>
        match.rects.map((r, ri) => {
          const isCurrent = globalIndex === currentMatchIndex
          return (
            <rect
              key={`${globalIndex}-${ri}`}
              x={r.x * scale}
              y={(pageHeightPt - r.y - r.h) * scale}
              width={r.w * scale}
              height={r.h * scale}
              fill={isCurrent ? '#ff9900' : '#ffff00'}
              fillOpacity={isCurrent ? 0.55 : 0.35}
            />
          )
        })
      )}
    </svg>
  )
}
