class TrieNode {
  children = new Map<string, TrieNode>()
  terms = new Set<string>()
}

export class PrefixTrie {
  private root = new TrieNode()

  insert(term: string): void {
    const normalized = term.trim().toLowerCase()
    if (!normalized) return

    let node = this.root
    for (const ch of normalized) {
      let next = node.children.get(ch)
      if (!next) {
        next = new TrieNode()
        node.children.set(ch, next)
      }
      node = next
      node.terms.add(term)
    }
  }

  searchPrefix(prefix: string, limit = 6): string[] {
    const normalized = prefix.trim().toLowerCase()
    if (!normalized) return []

    let node = this.root
    for (const ch of normalized) {
      const next = node.children.get(ch)
      if (!next) return []
      node = next
    }

    return Array.from(node.terms).slice(0, limit)
  }
}
