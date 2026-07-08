import type { ErrorDetail } from '../../service-runtime/errors/error-catalogue';
import { ValidationFailedError } from '../../service-runtime/errors/service-error';

export interface WorkflowNode {
  readonly id: string;
  readonly prompt: string;
  readonly yes: string | null;
  readonly no: string | null;
}

export interface WorkflowGraph {
  readonly nodes: readonly WorkflowNode[];
}

export const MAXIMUM_NODES = 50;

export const MAXIMUM_NODE_ID_LENGTH = 64;

export const MAXIMUM_PROMPT_LENGTH = 500;

const NODE_MEMBERS = ['id', 'prompt', 'yes', 'no'] as const;

const GRAPH_MEMBERS = ['nodes'] as const;

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function readIdentifier(value: unknown, field: string, problems: ErrorDetail[]): string | null {
  if (typeof value !== 'string') {
    problems.push({ field, message: 'must be a string' });
    return null;
  }

  const trimmed = value.trim();

  if (trimmed.length === 0) {
    problems.push({ field, message: 'must not be empty' });
    return null;
  }

  if (trimmed.length > MAXIMUM_NODE_ID_LENGTH) {
    problems.push({ field, message: `must be at most ${MAXIMUM_NODE_ID_LENGTH} characters` });
    return null;
  }

  return trimmed;
}

function readPrompt(value: unknown, field: string, problems: ErrorDetail[]): string | null {
  if (typeof value !== 'string') {
    problems.push({ field, message: 'must be a string' });
    return null;
  }

  const trimmed = value.trim();

  if (trimmed.length === 0) {
    problems.push({ field, message: 'must not be empty' });
    return null;
  }

  if (trimmed.length > MAXIMUM_PROMPT_LENGTH) {
    problems.push({ field, message: `must be at most ${MAXIMUM_PROMPT_LENGTH} characters` });
    return null;
  }

  return trimmed;
}

function readEdge(value: unknown, field: string, problems: ErrorDetail[]): string | null | undefined {
  if (value === null) {
    return null;
  }

  if (typeof value !== 'string') {
    problems.push({ field, message: 'must be a string or null' });
    return undefined;
  }

  const trimmed = value.trim();

  if (trimmed.length === 0) {
    problems.push({ field, message: 'must name a node or be null' });
    return undefined;
  }

  return trimmed;
}

function readNode(entry: unknown, index: number, problems: ErrorDetail[]): WorkflowNode | null {
  const field = `nodes[${index}]`;

  if (!isPlainObject(entry)) {
    problems.push({ field, message: 'must be an object' });
    return null;
  }

  for (const member of Object.keys(entry)) {
    if (!(NODE_MEMBERS as readonly string[]).includes(member)) {
      problems.push({ field: `${field}.${member}`, message: 'is not a member of a workflow node' });
    }
  }

  const id = readIdentifier(entry['id'], `${field}.id`, problems);
  const prompt = readPrompt(entry['prompt'], `${field}.prompt`, problems);
  const yes = readEdge(entry['yes'], `${field}.yes`, problems);
  const no = readEdge(entry['no'], `${field}.no`, problems);

  if (id === null || prompt === null || yes === undefined || no === undefined) {
    return null;
  }

  return { id, prompt, yes, no };
}

   
                                                                    
  
                                                                                
                                                                             
                                                                             
                                                                               
                  
  
                                                
  
                                                                               
                                                            
                                                                              
                                                      
                                                                               
                                                                          
                                                                 
   
export function readWorkflowGraph(value: unknown): WorkflowGraph {
  if (!isPlainObject(value)) {
    throw new ValidationFailedError([{ field: 'graph', message: 'must be an object' }]);
  }

  const problems: ErrorDetail[] = [];

  for (const member of Object.keys(value)) {
    if (!(GRAPH_MEMBERS as readonly string[]).includes(member)) {
      problems.push({ field: member, message: 'is not a member of a workflow graph' });
    }
  }

  const raw = value['nodes'];

  if (!Array.isArray(raw)) {
    problems.push({ field: 'nodes', message: 'must be an array' });
    throw new ValidationFailedError(problems);
  }

  if (raw.length === 0) {
    problems.push({ field: 'nodes', message: 'must hold at least one node' });
  }

  if (raw.length > MAXIMUM_NODES) {
    problems.push({ field: 'nodes', message: `must hold at most ${MAXIMUM_NODES} nodes` });
  }

  const nodes: WorkflowNode[] = [];
  const identifiers = new Set<string>();

  for (const [index, entry] of raw.entries()) {
    const node = readNode(entry, index, problems);

    if (node === null) {
      continue;
    }

    if (identifiers.has(node.id)) {
      problems.push({ field: `nodes[${index}].id`, message: 'must be unique within the graph' });
      continue;
    }

    identifiers.add(node.id);
    nodes.push(node);
  }

  for (const [index, node] of nodes.entries()) {
    for (const edge of ['yes', 'no'] as const) {
      const target = node[edge];

      if (target !== null && !identifiers.has(target)) {
        problems.push({ field: `nodes[${index}].${edge}`, message: 'must name a node of this graph' });
      }
    }
  }

  for (const [index, node] of nodes.entries()) {
    if ((node.yes === null) !== (node.no === null)) {
      problems.push({ field: `nodes[${index}]`, message: 'must carry both edges or neither' });
    }
  }

  if (nodes.length > 0 && !nodes.some((node) => node.yes === null && node.no === null)) {
    problems.push({
      field: 'nodes',
      message: 'must hold a node with no outgoing edge, so that a run can end',
    });
  }

  if (problems.length > 0) {
    throw new ValidationFailedError(problems);
  }

  return { nodes };
}
