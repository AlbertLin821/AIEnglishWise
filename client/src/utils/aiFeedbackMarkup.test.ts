import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { renderAiFeedbackMarkup } from './aiFeedbackMarkup';

function render(text: string): string {
  return renderToStaticMarkup(
    React.createElement(React.Fragment, null, ...renderAiFeedbackMarkup(text)),
  );
}

describe('renderAiFeedbackMarkup', () => {
  it('renders paired underline markers without exposing raw tags', () => {
    expect(render('Change <u>very big</u> to significant.')).toBe(
      'Change <u>very big</u> to significant.',
    );
  });

  it('removes orphaned and escaped underline markers', () => {
    const output = render('Fix </u>this &lt;u&gt;word and <u>that');
    expect(output).toBe('Fix this word and that');
    expect(output).not.toContain('&lt;u&gt;');
    expect(output).not.toContain('&lt;/u&gt;');
  });
});
