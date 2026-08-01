import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import ReactFlow, { Background, Controls, MarkerType, MiniMap, addEdge, useEdgesState, useNodesState } from 'reactflow';
import type { Connection, Edge, Node } from 'reactflow';
import { DecisionNode } from './DecisionNode';
import type { DecisionData } from './DecisionNode';
import { api, saveToken, token as storedToken } from './api';
import type { ServerGraph, Task, Workflow, WorkflowRun } from './types';

const nodeTypes = { decision: DecisionNode };
const EDGE_OPTIONS = {
  type: 'smoothstep',
  markerEnd: { type: MarkerType.ArrowClosed },
  labelBgPadding: [6, 3] as [number, number],
};

type GraphNode = Node<DecisionData>;

function layout(index: number): { x: number; y: number } {
  return { x: 80 + (index % 4) * 260, y: 80 + Math.floor(index / 4) * 190 };
}

function fromServerGraph(graph: ServerGraph): { nodes: GraphNode[]; edges: Edge[] } {
  const nodes: GraphNode[] = graph.nodes.map((node, index) => ({
    id: node.id,
    type: 'decision',
    position: layout(index),
    data: { prompt: node.prompt },
  }));
  const edges: Edge[] = [];

  for (const node of graph.nodes) {
    if (node.yes !== null) {
      edges.push({
        id: `${node.id}-yes`,
        source: node.id,
        sourceHandle: 'yes',
        target: node.yes,
        label: 'YES',
        ...EDGE_OPTIONS,
      });
    }
    if (node.no !== null) {
      edges.push({
        id: `${node.id}-no`,
        source: node.id,
        sourceHandle: 'no',
        target: node.no,
        label: 'NO',
        ...EDGE_OPTIONS,
      });
    }
  }

  return { nodes, edges };
}

function toServerGraph(nodes: readonly GraphNode[], edges: readonly Edge[]): ServerGraph {
  return {
    nodes: nodes.map((node) => ({
      id: node.id,
      prompt: node.data.prompt,
      yes: edges.find((edge) => edge.source === node.id && edge.sourceHandle === 'yes')?.target ?? null,
      no: edges.find((edge) => edge.source === node.id && edge.sourceHandle === 'no')?.target ?? null,
    })),
  };
}

function wouldCycle(nodes: readonly GraphNode[], edges: readonly Edge[], proposed: Connection): boolean {
  if (proposed.source === proposed.target) {
    return true;
  }

  const next = edges
    .filter((edge) => !(edge.source === proposed.source && edge.sourceHandle === proposed.sourceHandle))
    .concat({ id: 'proposed', source: proposed.source ?? '', target: proposed.target ?? '' });
  const seen = new Set<string>();
  const stack = [proposed.target ?? ''];

  while (stack.length > 0) {
    const current = stack.pop() as string;

    if (current === proposed.source) {
      return true;
    }
    if (seen.has(current)) {
      continue;
    }

    seen.add(current);
    for (const edge of next) {
      if (edge.source === current) {
        stack.push(edge.target);
      }
    }
  }

  return nodes.length === 0;
}

function describeGraphProblem(nodes: readonly GraphNode[], edges: readonly Edge[]): string | null {
  if (nodes.length === 0) {
    return 'add at least one node';
  }

  for (const node of nodes) {
    const yes = edges.find((edge) => edge.source === node.id && edge.sourceHandle === 'yes');
    const no = edges.find((edge) => edge.source === node.id && edge.sourceHandle === 'no');

    if ((yes === undefined) !== (no === undefined)) {
      return `“${node.data.prompt}” needs both a YES and a NO edge, or neither`;
    }
  }

  return null;
}

export function App(): JSX.Element {
  const [tokenInput, setTokenInput] = useState(storedToken());
  const [workflows, setWorkflows] = useState<readonly Workflow[]>([]);
  const [tasks, setTasks] = useState<readonly Task[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [name, setName] = useState('My decision flow');
  const [taskId, setTaskId] = useState('');
  const [nodes, setNodes, onNodesChange] = useNodesState<DecisionData>([]);
  const [edges, setEdges, onEdgesChange] = useEdgesState([]);
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null);
  const [run, setRun] = useState<WorkflowRun | null>(null);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);
  const counter = useRef(0);

  const selectedNode = nodes.find((node) => node.id === selectedNodeId) ?? null;

  const load = useCallback(async () => {
    setBusy(true);
    setError('');

    try {
      const [workflowPage, taskPage] = await Promise.all([api.workflows(), api.tasks()]);
      setWorkflows(workflowPage.items);
      setTasks(taskPage.items);
      setTaskId((current) => (current === '' ? (taskPage.items[0]?.id ?? '') : current));
      setNotice(`connected: ${workflowPage.items.length} workflow(s), ${taskPage.items.length} task(s)`);
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : String(failure));
      setWorkflows([]);
      setTasks([]);
    } finally {
      setBusy(false);
    }
  }, []);

  useEffect(() => {
    if (storedToken() !== '') {
      void load();
    }
  }, [load]);

  useEffect(() => {
    if (run === null || run.state === 'completed' || run.state === 'failed') {
      return;
    }

    const timer = window.setInterval(() => {
      if (selectedId === null) {
        return;
      }

      api
        .run(selectedId, run.id)
        .then((next) => setRun(next))
        .catch((failure: unknown) => setError(failure instanceof Error ? failure.message : String(failure)));
    }, 1000);

    return () => window.clearInterval(timer);
  }, [run, selectedId]);

  useEffect(() => {
    const outcomes = new Map<string, 'completed' | 'failed'>();

    for (const step of run?.steps ?? []) {
      outcomes.set(step.nodeId, step.outcome === 'failed' ? 'failed' : 'completed');
    }

    setNodes((current) =>
      current.map((node) => ({
        ...node,
        data: { ...node.data, ...(outcomes.has(node.id) ? { outcome: outcomes.get(node.id) } : {}) },
      })),
    );
  }, [run, setNodes]);

  const open = useCallback(
    (workflow: Workflow) => {
      const graph = fromServerGraph(workflow.graph);

      setSelectedId(workflow.id);
      setName(workflow.name);
      setNodes(graph.nodes);
      setEdges(graph.edges);
      setSelectedNodeId(null);
      setRun(null);
      setError('');
      setNotice(`opened “${workflow.name}”`);
    },
    [setEdges, setNodes],
  );

  const createNew = (): void => {
    counter.current += 1;
    const id = `decision-${counter.current}`;
    const graph = fromServerGraph({ nodes: [{ id, prompt: 'Is this a defect?', yes: null, no: null }] });

    setSelectedId(null);
    setName('My decision flow');
    setNodes(graph.nodes);
    setEdges([]);
    setSelectedNodeId(id);
    setRun(null);
    setError('');
    setNotice('a new flow; save it to give it an identifier');
  };

  const addNode = (): void => {
    counter.current += 1;
    const id = `decision-${Date.now()}-${counter.current}`;

    setNodes((current) => [
      ...current,
      { id, type: 'decision', position: layout(current.length), data: { prompt: 'Is this urgent?' } },
    ]);
    setSelectedNodeId(id);
  };

  const removeNode = (): void => {
    if (selectedNodeId === null) {
      return;
    }

    setNodes((current) => current.filter((node) => node.id !== selectedNodeId));
    setEdges((current) => current.filter((edge) => edge.source !== selectedNodeId && edge.target !== selectedNodeId));
    setSelectedNodeId(null);
  };

  const updatePrompt = (prompt: string): void => {
    setNodes((current) =>
      current.map((node) => (node.id === selectedNodeId ? { ...node, data: { ...node.data, prompt } } : node)),
    );
  };

  const setDoor = (door: 'yes' | 'no', target: string | null): void => {
    if (selectedNodeId === null) {
      return;
    }

    setEdges((current) => {
      const without = current.filter((edge) => !(edge.source === selectedNodeId && edge.sourceHandle === door));

      if (target === null) {
        return without;
      }

      return addEdge(
        {
          id: `${selectedNodeId}-${door}`,
          source: selectedNodeId,
          sourceHandle: door,
          target,
          label: door.toUpperCase(),
          ...EDGE_OPTIONS,
        },
        without,
      );
    });
  };

  const connect = (connection: Connection): void => {
    if (connection.source === null || connection.target === null || connection.sourceHandle === null) {
      return;
    }

    const source = connection.source;
    const handle = connection.sourceHandle;

    if (wouldCycle(nodes, edges, connection)) {
      setError('that connection would send the flow in a circle');
      return;
    }

    setEdges((current) =>
      addEdge(
        {
          ...connection,
          id: `${source}-${handle}`,
          label: handle.toUpperCase(),
          ...EDGE_OPTIONS,
        },
        current.filter((edge) => !(edge.source === source && edge.sourceHandle === handle)),
      ),
    );
    setError('');
  };

  const save = useCallback(async () => {
    const problem = describeGraphProblem(nodes, edges);

    if (problem !== null) {
      setError(problem);
      return null;
    }
    if (name.trim() === '') {
      setError('give the flow a name');
      return null;
    }

    setBusy(true);
    setError('');

    try {
      const graph = toServerGraph(nodes, edges);
      const saved =
        selectedId === null
          ? await api.createWorkflow(name.trim(), graph)
          : await api.replaceWorkflow(selectedId, name.trim(), graph);

      setSelectedId(saved.id);
      setWorkflows((current) => {
        const without = current.filter((workflow) => workflow.id !== saved.id);

        return [saved, ...without];
      });
      setNotice(`saved “${saved.name}”`);
      return saved;
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : String(failure));
      return null;
    } finally {
      setBusy(false);
    }
  }, [edges, name, nodes, selectedId]);

  const startRun = async (): Promise<void> => {
    if (taskId === '') {
      setError('choose a task to run the flow over');
      return;
    }

    const saved = await save();

    if (saved === null) {
      return;
    }

    setBusy(true);
    setError('');

    try {
      const started = await api.startRun(saved.id, taskId);
      setRun(started);
      setNotice(`run ${started.id} admitted (${started.state}); polling`);
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : String(failure));
    } finally {
      setBusy(false);
    }
  };

  const exportJson = (): void => {
    const document_ = JSON.stringify({ name, graph: toServerGraph(nodes, edges) }, null, 2);
    const url = URL.createObjectURL(new Blob([document_], { type: 'application/json' }));
    const anchor = document.createElement('a');

    anchor.href = url;
    anchor.download = `${name.replace(/[^a-z0-9]+/gi, '-').toLowerCase() || 'workflow'}.json`;
    anchor.click();
    URL.revokeObjectURL(url);
  };

  const importJson = async (file: File): Promise<void> => {
    try {
      const parsed = JSON.parse(await file.text()) as { name?: unknown; graph?: unknown; nodes?: unknown };
      const graph = (parsed.graph ?? parsed) as ServerGraph;

      if (!Array.isArray(graph.nodes) || graph.nodes.length === 0) {
        throw new Error('the file carries no nodes');
      }

      const converted = fromServerGraph(graph);

      setSelectedId(null);
      setName(typeof parsed.name === 'string' ? parsed.name : 'Imported flow');
      setNodes(converted.nodes);
      setEdges(converted.edges);
      setSelectedNodeId(converted.nodes[0]?.id ?? null);
      setNotice('imported; save it to give it an identifier');
      setError('');
    } catch (failure) {
      setError(`the file could not be imported: ${failure instanceof Error ? failure.message : String(failure)}`);
    }
  };

  const activeEdge = useMemo(() => {
    const last = run?.steps[run.steps.length - 1];

    return last === undefined ? null : `${last.nodeId}-${last.answer === 'YES' ? 'yes' : 'no'}`;
  }, [run]);

  const drawnEdges = useMemo(
    () =>
      edges.map((edge) => ({
        ...edge,
        animated: edge.id === activeEdge,
        className: edge.id === activeEdge ? 'active-edge' : '',
      })),
    [activeEdge, edges],
  );

  const graphProblem = describeGraphProblem(nodes, edges);

  return (
    <div className="shell">
      <a className="skip" href="#canvas">
        Skip to the canvas
      </a>
      <header>
        <h1>Strata decision flow</h1>
        <div className="token">
          <label htmlFor="token">Bearer token</label>
          <input
            id="token"
            type="password"
            autoComplete="off"
            value={tokenInput}
            onChange={(event) => setTokenInput(event.target.value)}
            placeholder="paste the token from /auth/login"
          />
          <button
            type="button"
            onClick={() => {
              saveToken(tokenInput);
              void load();
            }}
          >
            Connect
          </button>
        </div>
      </header>

      {error !== '' && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      {notice !== '' && <p className="notice">{notice}</p>}

      <div className="layout">
        <aside>
          <h2>Workflows</h2>
          <button type="button" onClick={createNew}>
            New flow
          </button>
          <ul className="list">
            {workflows.map((workflow) => (
              <li key={workflow.id}>
                <button
                  type="button"
                  className={workflow.id === selectedId ? 'selected row' : 'row'}
                  onClick={() => open(workflow)}
                >
                  {workflow.name}
                </button>
              </li>
            ))}
            {workflows.length === 0 && <li className="notice">No saved workflows yet.</li>}
          </ul>

          <h2>Run</h2>
          <label htmlFor="task">Task</label>
          <select id="task" value={taskId} onChange={(event) => setTaskId(event.target.value)}>
            {tasks.map((task) => (
              <option key={task.id} value={task.id}>
                {task.title}
              </option>
            ))}
          </select>
          <label htmlFor="name">Name</label>
          <input id="name" value={name} onChange={(event) => setName(event.target.value)} />
          <div className="buttons">
            <button type="button" onClick={() => void save()} disabled={busy}>
              Save
            </button>
            <button type="button" onClick={() => void startRun()} disabled={busy}>
              Run
            </button>
          </div>
          <div className="buttons">
            <button type="button" className="secondary" onClick={addNode}>
              Add node
            </button>
            <button type="button" className="secondary" onClick={exportJson}>
              Export
            </button>
            <button type="button" className="secondary" onClick={() => fileInput.current?.click()}>
              Import
            </button>
            <input
              ref={fileInput}
              type="file"
              accept="application/json"
              hidden
              onChange={(event) => {
                const file = event.target.files?.[0];

                if (file !== undefined) {
                  void importJson(file);
                }
              }}
            />
          </div>
          {graphProblem !== null && <p className="notice">Check: {graphProblem}</p>}
        </aside>

        <main id="canvas">
          <ReactFlow
            nodes={nodes}
            edges={drawnEdges}
            nodeTypes={nodeTypes}
            onNodesChange={onNodesChange}
            onEdgesChange={onEdgesChange}
            onConnect={connect}
            onNodeClick={(_, node) => setSelectedNodeId(node.id)}
            onSelectionChange={({ nodes: selected }) => setSelectedNodeId(selected[0]?.id ?? null)}
            fitView
            deleteKeyCode={['Backspace', 'Delete']}
            proOptions={{ hideAttribution: true }}
          >
            <Background />
            <Controls />
            <MiniMap pannable zoomable />
          </ReactFlow>
        </main>

        <aside>
          <h2>Inspector</h2>
          {selectedNode === null ? (
            <p className="notice">Select a node to edit its question and its doors.</p>
          ) : (
            <>
              <label htmlFor="prompt">Question</label>
              <textarea
                id="prompt"
                rows={4}
                value={selectedNode.data.prompt}
                onChange={(event) => updatePrompt(event.target.value)}
              />
              <label htmlFor="yes">YES leads to</label>
              <select
                id="yes"
                value={
                  edges.find((edge) => edge.source === selectedNode.id && edge.sourceHandle === 'yes')?.target ?? ''
                }
                onChange={(event) => setDoor('yes', event.target.value === '' ? null : event.target.value)}
              >
                <option value="">nowhere (terminal)</option>
                {nodes
                  .filter((node) => node.id !== selectedNode.id)
                  .map((node) => (
                    <option key={node.id} value={node.id}>
                      {node.data.prompt}
                    </option>
                  ))}
              </select>
              <label htmlFor="no">NO leads to</label>
              <select
                id="no"
                value={
                  edges.find((edge) => edge.source === selectedNode.id && edge.sourceHandle === 'no')?.target ?? ''
                }
                onChange={(event) => setDoor('no', event.target.value === '' ? null : event.target.value)}
              >
                <option value="">nowhere (terminal)</option>
                {nodes
                  .filter((node) => node.id !== selectedNode.id)
                  .map((node) => (
                    <option key={node.id} value={node.id}>
                      {node.data.prompt}
                    </option>
                  ))}
              </select>
              <button type="button" className="danger" onClick={removeNode}>
                Delete node
              </button>
            </>
          )}

          <h2>Run log</h2>
          {run === null ? (
            <p className="notice">No run yet. Choose a task and press Run.</p>
          ) : (
            <>
              <p>
                State: <strong className={`state ${run.state}`}>{run.state}</strong>
              </p>
              <table>
                <thead>
                  <tr>
                    <th>#</th>
                    <th>Node</th>
                    <th>Answer</th>
                    <th>Outcome</th>
                  </tr>
                </thead>
                <tbody>
                  {run.steps.map((step) => (
                    <tr key={step.position}>
                      <td>{step.position}</td>
                      <td>{step.nodeId}</td>
                      <td>{step.answer ?? '—'}</td>
                      <td className={`state ${step.outcome}`}>{step.outcome}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {run.steps.some((step) => step.failureReason !== null) && (
                <p className="error">
                  {run.steps
                    .filter((step) => step.failureReason !== null)
                    .map((step) => `${step.nodeId}: ${step.failureReason}`)
                    .join('; ')}
                </p>
              )}
            </>
          )}

          <details>
            <summary>Nodes and edges as a table</summary>
            <table>
              <thead>
                <tr>
                  <th>Node</th>
                  <th>Question</th>
                  <th>YES</th>
                  <th>NO</th>
                </tr>
              </thead>
              <tbody>
                {toServerGraph(nodes, edges).nodes.map((node) => (
                  <tr key={node.id}>
                    <td>{node.id}</td>
                    <td>{node.prompt}</td>
                    <td>{node.yes ?? '—'}</td>
                    <td>{node.no ?? '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </details>
        </aside>
      </div>
    </div>
  );
}
