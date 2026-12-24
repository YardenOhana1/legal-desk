// Optional local language model (DictaLM 3.0, Hebrew). Runs on this computer: no key, no network.
import fs from 'node:fs';
import { MODEL_FILE, MODEL_NAME } from '../config.js';

const SYSTEM = [
  'אתה עוזר לעורך דין. אתה מקבל סעיף אחד ושאלה.',
  'כתוב משפט אחד בעברית שאומר מה הסעיף קובע לגבי השאלה.',
  'השתמש רק במידע שבסעיף ובמילים שלו. שמור על כל המספרים, התנאים והסייגים.',
  'אל תענה "כן" או "לא". אל תוסיף ידע משלך.',
].join('\n');

const EXAMPLE = {
  question: 'האם אפשר להחזיר את הציוד אחרי 20 ימים?',
  clause: 'השוכר יחזיר את הציוד תוך 7 ימים.',
  answer: 'השוכר יחזיר את הציוד תוך 7 ימים.',
};

const user = ({ question, clause }) => `<|im_start|>user\nסעיף:\n${clause}\n\nשאלה: ${question}<|im_end|>\n`;
const assistant = '<|im_start|>assistant\n<think>\n\n</think>\n\n';

export const buildPrompt = (input) =>
  `<|im_start|>system\n${SYSTEM}<|im_end|>\n${user(EXAMPLE)}${assistant}${EXAMPLE.answer}<|im_end|>\n${user(input)}${assistant}`;

/** Loads the model, or returns null when it is not installed. */
export async function loadModel() {
  if (process.env.LEGAL_DESK_MODEL === 'off' || !fs.existsSync(MODEL_FILE)) return null;
  let llama;
  try {
    const { getLlama, LlamaCompletion, LlamaLogLevel } = await import('node-llama-cpp');
    llama = await getLlama({ logLevel: LlamaLogLevel.error });
    const model = await llama.loadModel({ modelPath: MODEL_FILE });
    const context = await model.createContext({ contextSize: 4096 });
    const sequence = context.getSequence();
    const completion = new LlamaCompletion({ contextSequence: sequence });
    let queue = Promise.resolve();

    const generate = async (input) => {
      await sequence.clearHistory();
      const text = await completion.generateCompletion(model.tokenize(buildPrompt(input), true), {
        temperature: 0,
        maxTokens: 300,
        customStopTriggers: ['<|im_end|>', '\n'],
      });
      return text.trim();
    };
    return {
      name: MODEL_NAME,
      // One request at a time: the context holds a single conversation.
      write(input) {
        const result = queue.then(() => generate(input));
        queue = result.catch(() => {});
        return result;
      },
      dispose: () => llama.dispose(),
    };
  } catch (error) {
    console.error('The local model could not be loaded, answers will be quotes:', error.message);
    await llama?.dispose();
    return null;
  }
}
