import { compare, extractTheFile, membersOf } from '../rematch/rematch';

describe('the rematch', () => {
  describe('the code the AI answered with', () => {
    it('takes the one code block the answer carries', () => {
      const answer = 'Here you go:\n\n```javascript\nconst answer = 1;\n```\n\nHope that helps.';

      expect(extractTheFile(answer)).toBe('const answer = 1;\n');
    });

    it('takes a block that carries no language of its own', () => {
      expect(extractTheFile('```\nconst answer = 1;\n```')).toBe('const answer = 1;\n');
    });

    it('is not ended by a backtick the code itself carries', () => {
      const answer = [
        '```javascript',
        'const message = `the answer is ${answer}`;',
        'const other = `a backtick on its own: \\` still code`;',
        '```',
      ].join('\n');

      expect(extractTheFile(answer)).toBe(
        [
          'const message = `the answer is ${answer}`;',
          'const other = `a backtick on its own: \\` still code`;',
          '',
        ].join('\n'),
      );
    });

    it('refuses an answer with no code block rather than guessing', () => {
      expect(() => extractTheFile('I could not write the file.')).toThrow('the answer held no code block');
    });
  });

  describe('the members an answer carried', () => {
    it('names the members of an object, sorted', () => {
      expect(membersOf({ status: 200, code: 'not_found' })).toEqual(['code', 'status']);
    });

    it('names nothing for an answer that carried no object', () => {
      expect(membersOf(null)).toEqual([]);
      expect(membersOf([1, 2])).toEqual([]);
      expect(membersOf('a string')).toEqual([]);
    });
  });

  describe('the differences between the two sides', () => {
    const handBuilt = [
      { name: 'register the first account', status: 201, code: null, members: ['createdAt', 'email', 'id'] },
      { name: 'log in with the wrong password', status: 401, code: 'unauthorized', members: ['code', 'message'] },
    ];

    it('reports nothing when the two sides agree', () => {
      expect(compare(handBuilt, handBuilt)).toEqual([]);
    });

    it('names a status the two sides disagree about', () => {
      const generated = [{ ...handBuilt[0]!, status: 200 }, handBuilt[1]!];

      expect(compare(generated, handBuilt)).toEqual([
        'register the first account: the generated service answered 200, the hand-built one 201',
      ]);
    });

    it('names an error code the two sides disagree about', () => {
      const generated = [handBuilt[0]!, { ...handBuilt[1]!, code: 'forbidden' }];

      expect(compare(generated, handBuilt)).toEqual([
        'log in with the wrong password: the generated service answered with the code forbidden, the hand-built one with unauthorized',
      ]);
    });

    it('names a member one side carried and the other did not', () => {
      const generated = [{ ...handBuilt[0]!, members: ['email', 'id'] }, handBuilt[1]!];

      expect(compare(generated, handBuilt)).toEqual([
        'register the first account: the generated service answered with [email, id], the hand-built one with [createdAt, email, id]',
      ]);
    });

    it('does not compare the values, because an identifier and a timestamp differ by construction', () => {
      const generated = [{ ...handBuilt[0]!, members: ['createdAt', 'email', 'id'] }, handBuilt[1]!];

      expect(compare(generated, handBuilt)).toEqual([]);
    });
  });
});
