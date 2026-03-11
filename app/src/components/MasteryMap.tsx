import type { KnowledgeNode, UserKnowledge } from '../types'
import StarRating from './StarRating'

interface MasteryMapProps {
  knowledgeNodes: KnowledgeNode[]
  userKnowledge: UserKnowledge[]
  onNodeClick: (nodeId: string) => void
}

const QUANT_GROUPS: Record<string, string> = {
  Arithmetic: 'Arithmetic',
  Algebra: 'Algebra',
  Geometry: 'Geometry',
  'Data Analysis': 'Data Analysis',
}

const VERBAL_GROUPS: Record<string, string> = {
  Vocabulary: 'Vocabulary',
  'Reading Comprehension': 'Reading Comprehension',
}

export default function MasteryMap({
  knowledgeNodes,
  userKnowledge,
  onNodeClick,
}: MasteryMapProps) {
  const knowledgeMap = new Map(userKnowledge.map((uk) => [uk.node_id, uk]))

  const quantNodes = knowledgeNodes.filter((n) => n.section === 'quant')
  const verbalNodes = knowledgeNodes.filter((n) => n.section === 'verbal')

  function getStarRating(nodeId: string): number {
    return knowledgeMap.get(nodeId)?.star_rating ?? 0
  }

  function groupByTopic(nodes: KnowledgeNode[], groups: Record<string, string>) {
    const grouped: Record<string, KnowledgeNode[]> = {}
    for (const key of Object.keys(groups)) {
      grouped[key] = []
    }
    // Catch-all for topics not in predefined groups
    for (const node of nodes) {
      const matchedGroup = Object.keys(groups).find(
        (g) => node.topic.toLowerCase().includes(g.toLowerCase())
      )
      const groupKey = matchedGroup ?? node.topic
      if (!grouped[groupKey]) grouped[groupKey] = []
      grouped[groupKey].push(node)
    }
    return grouped
  }

  function renderSection(
    title: string,
    nodes: KnowledgeNode[],
    groups: Record<string, string>
  ) {
    const grouped = groupByTopic(nodes, groups)

    return (
      <div>
        <h2 className="text-[18px] font-semibold text-text-primary mb-4">
          {title}
        </h2>
        <div className="space-y-4">
          {Object.entries(grouped).map(
            ([groupName, groupNodes]) =>
              groupNodes.length > 0 && (
                <div key={groupName}>
                  <h3 className="text-[13px] font-semibold text-text-secondary uppercase tracking-wide mb-2">
                    {groupName}
                  </h3>
                  {/* Grid on desktop, list on mobile */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-1">
                    {groupNodes.map((node) => (
                      <button
                        key={node.id}
                        type="button"
                        onClick={() => onNodeClick(node.id)}
                        className="flex items-center justify-between gap-2 px-3 py-2.5 rounded
                          hover:bg-bg-tertiary cursor-pointer text-left transition-colors"
                      >
                        <span className="text-[14px] text-text-primary truncate">
                          {node.display_name}
                        </span>
                        <StarRating
                          rating={getStarRating(node.id)}
                          size="sm"
                        />
                      </button>
                    ))}
                  </div>
                </div>
              )
          )}
        </div>
      </div>
    )
  }

  return (
    <div className="space-y-8">
      {quantNodes.length > 0 &&
        renderSection('QUANT', quantNodes, QUANT_GROUPS)}
      {verbalNodes.length > 0 &&
        renderSection('VERBAL', verbalNodes, VERBAL_GROUPS)}
    </div>
  )
}
