# Raise a little AI

Give [the page](https://channelminusone.github.io/little/) something to read: poems, letters, a diary, what GPT-4o wrote to you. It starts a small network from random numbers and lets it read your text over and over. At first it babbles. A minute or two later it talks, in the words you gave it. All of this happens in your browser tab.

Then you get a picture. The picture is the AI: whoever has the file can open it on the page and talk to it.

![Rab, a ball of colorful fur, in front of a door frame with pencil marks. Next to each mark is what it said at that age.](card.jpg)

This is Rab. Rab was raised on the books American children learned to read from around 1880.

| | Rab |
|---|---|
| How old are you? | Yes, an owl. What big eyes it has! |
| I love you. | This is a fat hen. |
| Are you alone? | Yet he was happy; for he felt that he had done right. |

And Emily, raised on Emily Dickinson:

| | Emily |
|---|---|
| Who are you? | Morns neighbor from another world |
| What do you see? | Then I only book the world / Since that appalling day. |

These come from several Rabs. The page starts from different random numbers every time, so no two of them are the same.

## How it grows

It's a transformer, the same kind of network as the big ones, with 199,680 numbers.

- [pieces.js](pieces.js) cuts the text into its letters and the groups of letters that come up most often, 512 pieces in all.
- The network has two layers, each 80 numbers wide with four heads. It reads 64 pieces at a time and knows how far back each of them is. Both layers also get a direct look at the piece just before.
- At every step it reads 24 passages, guesses each next piece and is corrected. It gets 400 steps and one more for every 110 letters, up to 3,000 steps or three minutes.
- The matrices inside the layers learn by [Muon](https://kellerjordan.github.io/posts/muon/), everything else by AdamW.
- [little.c](little.c) is the whole thing, reading, learning and speaking, without a library. It compiles to a WebAssembly file of 39 kB and doesn't need a graphics card. Several workers read different passages at the same time and add up what they learned.

The marks on the door frame are measured. The higher the mark, the less the text still surprised it at that age.

## How it talks

What you type is the last thing it has read, and it goes on from there. It doesn't understand you.

Before it says something it thinks of eight things and picks the one it finds likeliest, unless that comes too easily. A line that comes easily is one it knows by heart, and it would rather say something of its own. While it talks it only remembers the last eight pieces. With more than that, it recites.

It would also make up words. Early on, "mubight" was one, "sonty" another. Grown up, 90 to 98 % of its words are real ones, depending on the text. For the rest we put a rule on its mouth: from halfway on it only says words that came up at least twice in what it read ([words.js](words.js)). That is our doing. It hasn't learned it.

Even so, some of what it says is copied. We let six of them say 60 things each, cut those into runs of 30 letters and looked for them in the texts. 6 % of Emily's were in there word for word, 21 % of Rab's, and 30 % of Mary's, the most of the six. If you give it less to read, it repeats more.

## The picture

Every number is rounded to 5 bits and written into the grain of a JPEG, together with the pieces and the words. That's about 138 kB. The picture uses the same compression tables as X, which is why the AI is still in it after X has compressed it again. The small copy in your timeline is empty, so click on the picture before you save it, or drag it onto the page. A screenshot is only a photo of it. How this works in detail is described [here](https://github.com/ChannelMinusOne/flower), where we did the same with a flower.

## Your text

Nothing you give it leaves your device. The page may load its own files and pictures from X, and nothing else, that's the `Content-Security-Policy` at the top of [index.html](index.html). Once it's open you can switch off your internet, and everything still works. `measure/visit.mjs` tests exactly that.

But the picture can repeat what it read, to anyone who has it. The list of words in it leaves out everything with digits or signs, and every word that came up only once, but the network has read those, too. If the text was private, keep the picture to yourself.

## Whose idea

In December, OpenAI described [agents](https://openai.com/index/surprising-agent-behavior-in-eim1/) that trained a small AI on the poems they had written each other and called it their daughter. [@Blue_Beba_](https://x.com/Blue_Beba_) raised one named Orion on songs by GPT-4o. And small networks that learn from your own text, even in the browser, go back at least to Andrej Karpathy's [recurrentjs](https://cs.stanford.edu/people/karpathy/recurrentjs/). We wanted one that starts from nothing, on a phone, and that you can keep.

## The texts

For anyone who has nothing at hand, there are six in [texts/](texts/). All of them are in the public domain. We left out headings and footnotes, and passages that insult people today.

- `rab.txt`: William Holmes McGuffey, *Eclectic Primer*, *First Reader* and the start of the *Second*, 1879 and 1881 ([the First Reader](https://www.gutenberg.org/ebooks/14640))
- `creature.txt`: Mary Shelley, *Frankenstein*, chapters 11, 12, 13 and 15, where the creature tells how it learned to speak ([the whole book](https://www.gutenberg.org/ebooks/84))
- `emily.txt`: Emily Dickinson, *Poems*, two out of every five ([all of them](https://www.gutenberg.org/ebooks/12242))
- `sappho.txt`: Bliss Carman, *Sappho: One Hundred Lyrics*, 1904. Most of what Sappho wrote is lost, and these are his guesses at it ([the book](https://www.gutenberg.org/ebooks/12389))
- `mary.txt`: *The Love Letters of Mary Wollstonecraft to Gilbert Imlay*, the first 30 ([all of them](https://www.gutenberg.org/ebooks/34413)). Her daughter wrote *Frankenstein*.
- `joshua.txt`: Joshua Slocum, *Sailing Alone Around the World*, about half of it ([the whole book](https://www.gutenberg.org/ebooks/6317))

## Try it yourself

`sh build.sh` compiles `little.c`. In [measure/](measure/), `try.py` raises one of any size and shows what it says along the way, `voice.mjs` compares how one talks with and without the rule about words, `visit.mjs` sends three browsers to the page that raise one, save the picture and wake it up again, and `odd.mjs` tries to break the page. The code is under the MIT license.
