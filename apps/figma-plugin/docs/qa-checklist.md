# Manual QA: the Figma plugin in Figma Desktop

The unit tests run against a fake. This is what only real Figma can confirm. Run it before a release (VAR-214), and after any change to the adapter, sync or write-back.

**Setup.** `npm run build` in `apps/figma-plugin`, then Plugins > Development > Import plugin from manifest, and choose `dist/manifest.json`. Use a **copy** of a design file that has: a two-mode collection (`light` / `dark`) whose variables alias into a single-mode collection; one variable of each type (COLOR, FLOAT, STRING, BOOLEAN); a name with a space and a capital letter; and one name that exists in two collections. A scratch file is better than a real one for the write checks.

Tick each item; note the Figma version.

## Opens and reads
- [ ] The plugin opens at the default size and shows the canvas (not blank, no error in the console).
- [ ] The footer shows the file's name.
- [ ] Light and dark Figma themes both look right; switching theme while it is open follows.
- [ ] Every collection and variable in the file appears; counts match the variables panel.
- [ ] A variable that aliases another draws a line to it; a chain of three draws three.
- [ ] A variable whose alias differs between modes shows each mode's value on its own theme.
- [ ] BOOLEAN, TIMING and EASING variables are shown and cannot be edited.

## Window and search
- [ ] The corner grip bottom-right resizes the plugin window by dragging, and the canvas fills it. It stops at the minimum and maximum sizes and never leaves the window unusable.
- [ ] The grip works from the keyboard: Tab to it, arrows resize by 20, Shift+arrow by 100.
- [ ] Close the plugin and open it again: the window opens at the size it was left at (kept in `figma.clientStorage`, per user). A size that no longer fits the screen is still usable.
- [ ] Plugins > Development > var(anvas shows two commands: **Open canvas** and **Reset window size**. After dragging the window to another size, closing it and running Reset window size, the window opens at 960 × 640, and the next plain run opens there too.
- [ ] At the minimum width (480), the header fits on one line and the minimap is not drawn and a toolbar that has not been dragged sits at the left, so the zoom controls do not cover it; from 640 up the minimap is back and the toolbar is centred.
- [ ] The search field filters as in the VS Code app: text does not filter until a comma, Enter or leaving the field commits it as a chip; chips combine with OR; matching is by name or value; a set matches by its label or any member; Backspace on an empty field removes the last chip.
- [ ] With a search active, deleting a variable still warns about every variable that links to it, including ones the search is hiding.

## Stays in step (VAR-209)
- [ ] Rename a variable in Figma's own panel: the canvas updates within about two seconds.
- [ ] Change a colour, add a variable, delete a variable, add a mode: the canvas follows each.
- [ ] Zoom, pan and open sets survive the update; cards that did not change do not move or flash. (Selection is not on the canvas yet; check it here once it is.)
- [ ] Delete a whole collection in Figma's panel: its cards go and nothing errors. Delete a variable that others alias: the lines to it go, or point at a card for what is left.
- [ ] Undo a change with ⌘Z in Figma: the canvas follows (Figma raises no event for it; only the poll can notice).
- [ ] On a large file (a thousand variables or more) the plugin and Figma stay responsive while it is open; note how long a read takes.
- [ ] Nothing flickers when the plugin itself writes (no echo): after an edit on the canvas the card changes once, not twice.

## Writes (VAR-210)
- [ ] **Run the live probe first** (`npm run live:writeback`, then paste `.generated/live/writeback.live.js` followed by `return await VarcanvasLive.run();` into `figma_execute` with the scratch file's `fileKey`). It runs every edit below through the real router against real `figma.variables` in its own `__live_probe__` collection, removes it afterwards, and reports what failed. The probe is also run against the fake in `test/main/liveProbe.test.ts`, so a failure in Figma is Figma's behaviour, not a typo in the probe.
- [ ] Edit a colour, a number and a string on the canvas: each appears in Figma's panel.
- [ ] Edit a value or a name inside a set that is open, and on a card drawn for the second mode of a variable: the change lands in that mode only.
- [ ] Draw a link between two variables: the target becomes an alias. Sever it (the × on the line): it takes the resolved value.
- [ ] Rename on the canvas: only the last part of the name changes, the group stays, and other variables still alias it.
- [ ] Create (the footer's New variable), duplicate and delete (right-click a card) a variable. Delete one that others alias: the plugin asks first and lists them; note what the canvas and Figma then show.
- [ ] Delete several variables at once is one ⌘Z; a failed edit leaves nothing half-made (no stray variable).
- [ ] Create a variable in a collection with two modes: both modes get the value. On a plan limited to one mode nothing about modes is offered.
- [ ] **Remap as…** (right-click a card, Type): a colour to Number, a number to Color, a string to Color. The variable keeps its name, group and collection, and the card stays where it is; in Figma's panel it is now last in its collection (Figma cannot place it). Its description and code syntax are kept; its scopes are back to All scopes. A variable in a two-mode collection keeps each mode's value where it fits.
- [ ] Remap a variable that others alias: they keep the value they showed, as a literal, and no longer link. Layers that used the variable lose the connection (their paint or number stays, unbound). Note what Figma shows.
- [ ] Type a colour on a number card (or a number on a colour card, or quoted text on either): the variable changes type, with that value in the mode the card is drawn in. Type plain words on one: refused, the type stays. Type a colour on a string: it stays a string.
- [ ] ⌘Z after a remap brings back the old variable, with its links.
- [ ] Try a link between a COLOR and a FLOAT: it is refused with a message and the file is unchanged.
- [ ] Try to edit a variable from a library: it is refused with a message.
- [ ] **Undo is Figma's own.** After a canvas edit, ⌘Z on the Figma canvas reverts exactly that edit (one step) and the plugin follows within about two seconds; ⌘⇧Z brings it back. See `docs/undo-probe.md`, which must have passed first.
- [ ] A generated set of variables (a ramp) is undone in one step.
- [ ] The plugin's own Undo button does the same as ⌘Z. There is no Redo button: the UI points to ⌘⇧Z.
- [ ] Undo never reverts something the designer did before the plugin's edit.

## Columns are collections (VAR-218)
Compare with the frames `Plugin Mockup - No Collections`, `Plugin Mockup - No Varianbles` and `Plugin Mockup - Variables and Collections` on the "Figma Plugin" page of the VarCanvas Figma file. The live probe also covers collection creation (create, refuse a duplicate name, one undo).
- [ ] A file with no collections shows one dashed "Create Collection" column and nothing else.
- [ ] Create Collection asks for a name; Create adds the collection in Figma's panel (one mode, no variables) and a column for it appears within about two seconds, with the dashed column after it. ⌘Z removes it.
- [ ] A name already used by another collection is refused with a message; an empty name does nothing.
- [ ] A collection with no variables is a column with its header and one "Create Token".
- [ ] A column with cards has "Create Token" above and below them; either one opens the new-variable dialog on that column's collection, and the variable lands in it (at the end: the API cannot place it).
- [ ] The columns are in the order the variables panel lists the collections; a variable and the one it aliases in the same collection share a column.
- [ ] With a search or a category picked, only columns with a match have a header, and no create buttons are drawn.
- [ ] A file with several hundred variables still pans and zooms smoothly with the headers and buttons in it.
- [ ] The sort menu on a header changes that column only. (Its wording is still the VS Code app's: "Explicit", "Workbench", "Dragging rewrites the files". Note anything misleading.)

## Header and toolbar

- [ ] The header has the brand, the search, **+**, Preferences, **?** and the System / Dark / Light switch. No Project setup or Reload button.
- [ ] **+** opens the new-variable dialog; in a file with no collections it opens the new-collection dialog instead.
- [ ] **?** opens "How it works"; **Got it** and the × close it.
- [ ] The switch overrides Figma's theme for the plugin; **System** follows Figma again (change Figma's theme while it is on System).
- [ ] The floating toolbar sits at the bottom: grip, Highlight Token Chain, Hide ghosts, a separator, the column / free-form switch (disabled). No @import button.
- [ ] With a card selected and the chain on, variables it does not link to (in either direction, through others) are faint; with Hide ghosts they are gone and the rest is packed to the top of its column and framed.
- [ ] **I** walks off, highlight, highlight + hide, highlight, off. **⌥I** locks the isolation to the cards it shows (the chain button shows a lock) and again releases it.
- [ ] Drag the grip, or use the arrow keys on it: the toolbar stays inside the canvas.

## Columns and panning
- [ ] The fold button at the right of a column header folds it to a strip: the title lies on its side, the icons stand in a column, the cards and their lines are gone, and the columns after it move up. The strip's top button (or a double-click on it) opens it again.
- [ ] A folded column has no Create Token buttons; the others keep theirs.
- [ ] A plain drag on the empty canvas draws a selection rectangle; Space + drag, or the middle button, pans.
- [ ] "Create Collection", "Create Token" and a header's buttons take a click, even with the pointer moving slightly.

## Sidebar
- [ ] The button at the top of the sidebar collapses it to a narrow strip: each category keeps its icon and its count, the names are in the tooltip. Pressing it again restores the width it had.
- [ ] The bar between the sidebar and the canvas drags it wider or narrower. Dragged narrower than about 110px it snaps to the strip; dragged out again it opens, and the cursor stays with the bar.
- [ ] Filtering by category works the same in the strip.
- [ ] With the bar focused, the left and right arrow keys resize it, Shift for bigger steps.

## Generators (VAR-46, VAR-183)
- [ ] + (header, or a column's Create Token) opens a menu: Single variable, Colour modifier, Generate Colour Shades, Generate Spacing Set. From a column, what is made goes in that collection.
- [ ] Generate Colour Shades with prefix `shade-brand` makes a group `shade-brand` of colour variables `50 … 900` in Figma's variables panel, the same value in every mode. The canvas shows them as one set.
- [ ] With Transparency on (Shaded), the variables carry their alpha in Figma (the panel shows the opacity).
- [ ] Right-click the set's card: "Regenerate shades (n variables)" opens on the set; change the seed and regenerate. Every variable keeps its id (links to it still work); a larger step count adds the new steps to the same group. If the set was made here, the modal opens on the seed and settings it was made with.
- [ ] In a collection with Light and Dark modes, regenerating from the base card leaves a step Dark overrides as it was; from the Dark card, only Dark changes.
- [ ] Generate Spacing Set offers no unit, and makes number variables `space/1 …`. Right-click its card to regenerate.
- [ ] Colour modifier at 40% from a colour that differs in Light and Dark makes a variable with each mode's colour at 40%. Changing the source later does NOT change it (Figma keeps values only).
- [ ] Each of these is one ⌘Z in Figma, the recipe included.

## The panel on the right
- [ ] Select one card: the panel opens with its path, its colour, its raw value, and its link chain. No File, no line.
- [ ] The chain starts where the value is held (with the value), runs down the links to the selected variable (ringed), then lists what takes its value, deeper ones indented.
- [ ] Click a step: the canvas pans to its card, at the same zoom. A step whose card is hidden by a filter says so.
- [ ] Select a set's card: the panel lists its members; no File.
- [ ] The grip on the panel's left edge resizes it; the chevron collapses it; × closes it until another card is selected.

## Preferences
- [ ] The Preferences button in the header opens the Preferences panel, with Maximum zoom at 100% on a fresh install. At 100% the + zoom control is disabled once the view is at 100%; at 200% it stops at 200%.
- [ ] Raise Maximum zoom, close the plugin, reopen it (in this file and in another): the value is as left. It is per user, not per file.
- [ ] Lower Maximum zoom while zoomed in past the new limit: the view eases back to the limit.
- [ ] Typing a value (say 250) in the field works digit by digit; out-of-range values settle on the nearest limit when the field is left.

## Remembers (VAR-211)
- [ ] Rearrange columns and change a sort mode, close the plugin, reopen it: the layout is as left.
- [ ] Close and reopen the file: same.
- [ ] A collaborator opening the file sees the same layout.

## Does not
- [ ] With the network off, nothing is lost and nothing waits (the plugin asks for no network access).
- [ ] The plugin does not appear to change anything on the canvas pages or in styles.
