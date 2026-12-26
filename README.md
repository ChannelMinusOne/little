# Raise a little AI

Give [the page](https://channelminusone.github.io/little/) something to read: poems, letters, a diary, what GPT-4o wrote to you. It starts a small network from random numbers and lets it read your text over and over. At first it babbles. A few minutes later it talks, in the words you gave it. All of this happens in your browser tab.

Then you get a picture. The picture is the AI: whoever has the file can drop it on the page and talk to it.

![The Creature, raised on what Frankenstein's creature says about learning to speak](card.jpg)

We asked two of them the same questions. One was raised on Emily Dickinson, the other on a hundred songs a poet imagined for Sappho.

| | Emily | Sappho |
|---|---|---|
| Who are you? | I here, until I read the plain; / Contented as if the steeples / Arctic strange, orderly, | Is the heart- and knowledge, / Yet, for one city / Make me for one enough! |
| What do you see? | Nor others should neighbor to died, / But it too insect my skies. | If love be all, / What should men do but love? |

## How it grows

It's a transformer, the same kind of network as the big ones, with 199,680 numbers.

- [pieces.js](pieces.js) cuts the text into its letters and the groups of letters that come up most often, 512 pieces in all.
- The network has two layers, each 80 numbers wide with four heads, and sees the last 64 pieces.
- At every step it reads 24 passages of 64 pieces, guesses each next piece and is corrected. It gets up to 1,200 steps. A slow device takes fewer, so that nobody waits much longer than three minutes.
- The matrices inside the layers learn by [Muon](https://kellerjordan.github.io/posts/muon/), everything else by AdamW. Muon made the biggest difference of all the things we tried.
- [little.c](little.c) is the whole thing, reading, learning and speaking, without a library. It compiles to a WebAssembly file of 35 kB and doesn't need a graphics card. Several workers read different passages at the same time and add up what they learned.

The marks on the door frame are measured. The higher the mark, the less the text still surprised it at that age.

## What it says

A network this small makes up words. "Mubight" was one, "sonty" another. Left alone, 68 to 89 % of its words were real ones, depending on the text. So we put a rule on its mouth: from halfway on it only says words that came up at least twice in what it read ([words.js](words.js)). That is our doing. It hasn't learned it.

Some of what it says is copied. Sappho's second answer up there is two lines from the book, word for word. We cut everything they said into runs of 30 letters and looked for those in the text. With prose, up to 18 % were in there, with verse up to 4 %. If you give it less to read, it repeats more.

It doesn't understand you. What you type is the last thing it has read, and it goes on from there.

## The picture

Every number is rounded to 5 bits and written into the grain of a JPEG, together with the pieces and the words. That's about 138 kB. The picture uses the same compression tables as X, which is why the AI is still in it after X has compressed it again. A screenshot is only a photo of it. How this works in detail is described [here](https://github.com/ChannelMinusOne/flower), where we did the same with a flower.

## Your text

Nothing you give it leaves your device. The page is only allowed to load its own files, that's the `Content-Security-Policy` at the top of [index.html](index.html).

But the picture can repeat what it read, to anyone who has it. The list of words in it leaves out everything with digits or signs, and every word that came up only once, but the network has read those, too. If the text was private, keep the picture to yourself.

## Whose idea

In December, OpenAI described [agents](https://openai.com/index/surprising-agent-behavior-in-eim1/) that trained a small AI on the poems they had written each other and called it their daughter. [@Blue_Beba_](https://x.com/Blue_Beba_) raised one named Orion on songs by GPT-4o. And small networks that learn from your own text, even in the browser, go back at least to Andrej Karpathy's [recurrentjs](https://cs.stanford.edu/people/karpathy/recurrentjs/). We wanted one that starts from nothing, on a phone, and that you can keep.

## The texts

For anyone who has nothing at hand, there are five in [texts/](texts/). All of them are in the public domain. We left out headings and footnotes, and passages that insult people today.

- `creature.txt`: Mary Shelley, *Frankenstein*, chapters 11, 12, 13 and 15, where the creature tells how it learned to speak ([the whole book](https://www.gutenberg.org/ebooks/84))
- `emily.txt`: Emily Dickinson, *Poems*, two out of every five ([all of them](https://www.gutenberg.org/ebooks/12242))
- `sappho.txt`: Bliss Carman, *Sappho: One Hundred Lyrics*, 1904. Most of what Sappho wrote is lost, and these are his guesses at it ([the book](https://www.gutenberg.org/ebooks/12389))
- `mary.txt`: *The Love Letters of Mary Wollstonecraft to Gilbert Imlay*, the first 30 ([all of them](https://www.gutenberg.org/ebooks/34413)). Her daughter wrote *Frankenstein*.
- `joshua.txt`: Joshua Slocum, *Sailing Alone Around the World*, about half of it ([the whole book](https://www.gutenberg.org/ebooks/6317))

## Try it yourself

`sh build.sh` compiles `little.c`. In [measure/](measure/), `try.py` raises one of any size and shows what it says along the way, `voice.mjs` compares how one speaks with and without the rule, and `visit.mjs` sends a browser to the page that raises one, saves the picture and wakes it up again. The code is under the MIT license.
