import type { WorkflowGraph } from './workflow-graph';

   
                           
  
                                                                            
                                                                          
                                                                           
                                                                  
  
                                                                              
                                                                          
                                                                      
  
                                                                           
                                                  
   
export function cycleIn(graph: WorkflowGraph): readonly string[] | null {
  const nodes = new Map(graph.nodes.map((node) => [node.id, node]));
  const entry = graph.nodes[0];

  if (entry === undefined) {
    return null;
  }

  const onPath = new Set<string>();
  const settled = new Set<string>();
  const path: string[] = [];

  const walk = (id: string): readonly string[] | null => {
    if (onPath.has(id)) {
      return path.slice(path.indexOf(id));
    }

    if (settled.has(id)) {
      return null;
    }

    const node = nodes.get(id);

    if (node === undefined) {
      return null;
    }

    onPath.add(id);
    path.push(node.id);

    for (const edge of [node.yes, node.no]) {
      if (edge === null) {
        continue;
      }

      const found = walk(edge);

      if (found !== null) {
        return found;
      }
    }

    path.pop();
    onPath.delete(node.id);
    settled.add(node.id);

    return null;
  };

  return walk(entry.id);
}
