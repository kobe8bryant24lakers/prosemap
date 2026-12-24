import type { AiStreamInput } from './ai-client.ts';
import { imageDataIn } from './embedded-images.ts';

const CHANGED_IMAGE = 'AI 改动了内嵌图片的名称，无法放回图片。请重新生成；原文未改动。';
const GUIDANCE = '\n文中形如 embedded-image-1a2b3c4d-24KB.png 的名称各代表一张内嵌图片，图片数据没有发送。保留图片时请将其名称原样保留，不要改写、翻译或新造名称。';
// Anything that looks like such a name, and the exact form that is given out.
const anyName = /embedded-image-[\w-]*(?:\.[\w-]+)*/gi, givenName = /embedded-image-[\da-f]{8}-[\d.]+(?:KB|MB)\.[\w-]+/;

/** Depends only on the image, so that a conversation can refer to it again later (FNV-1a). */
function fingerprint(data: string) {
  let hash = 0x811c9dc5;
  for (let index = 0; index < data.length; index += 1) hash = Math.imul(hash ^ data.charCodeAt(index), 0x01000193);
  return (hash >>> 0).toString(16).padStart(8, '0');
}

/**
 * A model cannot see base64 data, but it costs time and money. Give it a short name for each image instead,
 * and put the data back into its answer.
 */
export function liftImagesForAi(source: string) {
  const images = new Map<string, string>(), parts: string[] = [];
  let end = 0;
  for (const { from, to, format, size } of imageDataIn(source)) {
    const data = source.slice(from, to), nameOf = (seed: string) => `embedded-image-${fingerprint(seed)}-${size.replace(' ', '')}.${format}`;
    let name = nameOf(data);
    for (let seed = data; images.has(name) && images.get(name) !== data; name = nameOf(seed)) seed += ' ';
    images.set(name, data);
    parts.push(source.slice(end, from), name);
    end = to;
  }
  const text = parts.join('') + source.slice(end), own = new Set(text.match(anyName));
  return {
    text,
    /** A name that was changed fails the answer: the image would be lost. While an answer still arrives, its last name can be incomplete. */
    restore(answer: string, { partial = false } = {}) {
      return answer.replace(anyName, name => {
        const data = images.get(name);
        if (data === undefined && !partial && !own.has(name)) throw new Error(CHANGED_IMAGE);
        return data ?? name;
      });
    },
  };
}

/** The last step before a request leaves, whatever feature it comes from. */
export function aiInputWithoutImageData<Input extends Pick<AiStreamInput, 'system' | 'prompt' | 'history'>>(input: Input): Input {
  const lift = (text: string) => liftImagesForAi(text).text;
  const system = lift(input.system), prompt = lift(input.prompt), history = input.history?.map(message => ({ ...message, content: lift(message.content) }));
  const named = [system, prompt, ...(history ?? []).map(message => message.content)].some(text => givenName.test(text));
  return { ...input, system: named ? system + GUIDANCE : system, prompt, ...(history ? { history } : {}) };
}
