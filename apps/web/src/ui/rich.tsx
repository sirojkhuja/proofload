import { Fragment, type ReactNode } from 'react';
import type { Vars } from '@proofload/domain';
import { fill, t } from '../app/language.ts';

type Tags = Record<string, (children: string) => ReactNode>;

/**
 * Translates a sentence with a link or bold words inside, such as `Read <a>the guide</a> first.`
 * Translators can move the tag to where their language needs it.
 */
export function rich(text: string, tags: Tags, vars?: Vars): ReactNode {
  const parts = t(text).split(/<(\w+)>(.*?)<\/\1>/);
  // split() gives text, tag, content, text, tag, content, and so on.
  return parts.map((part, i) => {
    if (i % 3 === 1) return null;
    const filled = fill(part, vars);
    // oxlint-disable-next-line react/no-array-index-key -- the parts never change places
    if (i % 3 === 0) return <Fragment key={i}>{filled}</Fragment>;
    const tag = tags[parts[i - 1]];
    // oxlint-disable-next-line react/no-array-index-key -- the parts never change places
    return <Fragment key={i}>{tag ? tag(filled) : filled}</Fragment>;
  });
}
