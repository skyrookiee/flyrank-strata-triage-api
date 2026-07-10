import { loadPromptAsset } from '../../src/capabilities/ai-triage/prompt/prompt-asset';
import { renderPrompt } from '../../src/capabilities/ai-triage/prompt/prompt-builder';
import { assertPromptStatesTheContract } from '../support/prompt-assertions';
import type { RenderedPrompt } from '../support/prompt-assertions';

function theRenderedPrompt(): RenderedPrompt {
  return renderPrompt(loadPromptAsset(), { title: 'A task', description: 'A body' });
}

function without(rendered: RenderedPrompt, word: string): RenderedPrompt {
  const remove = new RegExp(`\\b${word}\\b`, 'g');

  return {
    systemPrompt: rendered.systemPrompt.replace(remove, 'removed'),
    userPrompt: rendered.userPrompt.replace(remove, 'removed'),
  };
}

describe('the rendered prompt', () => {
  it('states every permitted value, every output member, the uncertainty rule and the label rule', () => {
    expect(() => assertPromptStatesTheContract(theRenderedPrompt())).not.toThrow();
  });

  it('fails, naming the value, when a permitted category value is missing', () => {
    const damaged = without(theRenderedPrompt(), 'research');

    expect(() => assertPromptStatesTheContract(damaged)).toThrow(/research/);
  });

  it('fails, naming the value, when a permitted priority value is missing', () => {
    const damaged = without(theRenderedPrompt(), 'medium');

    expect(() => assertPromptStatesTheContract(damaged)).toThrow(/medium/);
  });

  it('fails, naming the member, when an output member is missing', () => {
    const damaged = without(theRenderedPrompt(), 'suggestedLabels');

    expect(() => assertPromptStatesTheContract(damaged)).toThrow(/suggestedLabels/);
  });

  it('fails when the uncertainty rule is missing', () => {
    const rendered = theRenderedPrompt();
    const damaged = {
      ...rendered,
      systemPrompt: rendered.systemPrompt.replace(/An ambiguous task[^\n]*/g, ''),
    };

    expect(() => assertPromptStatesTheContract(damaged)).toThrow(/uncertainty rule/);
  });

  it('fails when the label rule is missing', () => {
    const rendered = theRenderedPrompt();
    const damaged = {
      ...rendered,
      systemPrompt: rendered.systemPrompt.replace(/`suggestedLabels` is an array[^\n]*/g, ''),
    };

    expect(() => assertPromptStatesTheContract(damaged)).toThrow(/label rule/);
  });

  describe('the prompt defended against injection', () => {
    it('fails when the injection defence is missing', () => {
      const rendered = theRenderedPrompt();
      const damaged = {
        ...rendered,
        systemPrompt: rendered.systemPrompt.replace(/are data to be classified[^\n]*/g, ''),
      };

      expect(() => assertPromptStatesTheContract(damaged)).toThrow(/injection defence/);
    });
  });
});
