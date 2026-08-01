import { memo } from 'react';
import { Handle, Position } from 'reactflow';
import type { NodeProps } from 'reactflow';

export interface DecisionData {
  readonly prompt: string;
  readonly outcome?: 'running' | 'completed' | 'failed';
}

   
                                                                    
  
                                                                           
                                                                         
                                                       
   
export const DecisionNode = memo(function DecisionNode({ data, selected }: NodeProps<DecisionData>) {
  return (
    <div className={`decision ${selected ? 'selected' : ''} ${data.outcome ?? ''}`}>
      <Handle type="target" position={Position.Top} />
      <p className="decision-prompt">{data.prompt}</p>
      <div className="decision-doors">
        <span className="door yes">YES</span>
        <span className="door no">NO</span>
      </div>
      <Handle id="yes" type="source" position={Position.Bottom} style={{ left: '30%' }} />
      <Handle id="no" type="source" position={Position.Bottom} style={{ left: '70%' }} />
    </div>
  );
});
