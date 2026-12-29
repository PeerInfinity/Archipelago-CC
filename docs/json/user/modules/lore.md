# Lore Panel

The Lore panel shows short texts about the things in the world you are playing. At first every row says **???**. When you meet a thing, its row gets its name, and a click opens its text.

## What unlocks a text

| Thing | Unlocks when |
|---|---|
| A guardian, a gate, water, a character | you enter a room it is in |
| An item | you receive it. An item you already hold when the world is loaded counts too |
| A piece of information | you read it |

The panel does not have to be open for this.

## The card

An unlocked row opens to the same card as in the [Concept Library](./conceptLibrary.md): the names and texts the thing has in every content set, what it does in the rules, and where each text comes from. The text called **Lore** is this panel's own. Texts written by AI are marked **AI**.

The Concept Library shows the lore texts too, and hides none of them. Do not look there if you want to unlock them yourself.

## Which worlds have lore

Only the things of this world that have a lore text are in the list. Most worlds have none yet, and the panel says so.

To try it, choose the preset **Concept trial (maze + text adventure)** or **Meta theme trial (maze + text adventure)** in the Procgen Pipeline and generate the world. In a world of your own, lore needs maze or text adventure rooms, the boxes ticked under **Concepts**, and the items Progressive Sword or Progressive Swim among the world's items. The **meta** box under **Content set** adds its characters and information.

## What is remembered

Unlocked lore belongs to one world and one player. It stays after a new loop, a new game and a reload of the page. The same world loaded again has it too. A world made with another seed or other settings starts with everything locked.

**Forget unlocked lore** locks everything in this world again, after asking once. Other worlds keep theirs. What you meet again unlocks again: a room when you next enter it (not the one you are standing in), an item when you next receive it.

The [Storage](./storagePanel.md) panel can delete the unlocked lore of all worlds at once.

## If the texts do not load

The panel says so. **Try again** loads them again.
