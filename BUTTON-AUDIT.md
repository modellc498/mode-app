# Button audit

Every interactive control below either already opened a real screen or now does. Nothing in this pass uses a “coming soon” toast.

| Screen | Button | Previous behavior | New behavior |
| --- | --- | --- | --- |
| Feed | Story card | Opens that house’s story | Unchanged. Your Story uses the same height, radius, and name baseline as the magazine cards |
| Feed | Your Story plus | The whole tile opened a story or the composer | The dashed slot shows your profile photo, same place as the other cards. The plus on it still opens the camera. The card body still plays a live story |
| Feed | Bell | Opens Inbox | Unchanged |
| Feed | Menu | Opens Settings | Unchanged |
| Feed | Like | Writes a like | Unchanged |
| Feed | Comment | Opens the comment sheet | Unchanged |
| Feed | Save / share | Shares the editorial | Unchanged |
| Feed | Shop | Opens the shop sheet | Unchanged |
| Feed | Closet Alchemy | Opens Alchemy for that post | Unchanged |
| Feed | Fullscreen | Opens the post theater | Unchanged |
| Feed | Byline / author | Opens that profile | Unchanged |
| Feed | Follow sigil | Follows or unfollows | Unchanged |
| Explore | Search field | Filters houses, closet, tags | Unchanged |
| Explore | Filters | Toggles All houses / Shop the edit | Unchanged |
| Explore | Lane chips | Filters the masonry | Unchanged |
| Explore | More lanes | Scrolls the chip row | Unchanged |
| Explore | Curated picks | Toggles shoppable-only | Unchanged |
| Explore | Digitize | Opens the digitize flow | Unchanged |
| Explore | Aura | Opened Aura only when a post id existed | Always opens Aura, or Digitize when the rack is empty |
| Explore | Outfit AI | Opens Closet Alchemy | Unchanged |
| Explore | Masonry card | Opens the post theater | Unchanged |
| Explore | Recreate plus | Opens Alchemy for that card | Unchanged |
| Explore | Spark | Opens Alchemy | Unchanged |
| Explore | Profile avatar | Opens your profile | Unchanged |
| Explore | Hidden rack | Not on screen. The Labs “Hidden” switch stored a flag and changed nothing | Row appears on Explore while Hidden rack is on, and its button opens Digitize. Off removes the row |
| Create | Closet alchemy | Opens Alchemy | Unchanged |
| Create | Focus | Opens Settings | Unchanged |
| Create | More tools | Opens the create menu | Unchanged |
| Create | New Look, story, digitize, studio, atelier tiles | Open those flows | Unchanged |
| Create | Signal story | Not in the menu | Menu item while Labs “New” is on. Opens the story camera. Hidden when New is off |
| Story camera | Close, Photo, Video, shutter, flip, flash, zoom, roll, publish | File picker titled New Story | Live camera when permission is granted. .5 / 1× / 2× (and 3× when the device has it) zoom the lens or crop the still. Tap the shutter for a photo, then review it. Press and hold, then release, to record a video. Release opens playback review and does not post. Post writes that video or photo to Your Story and the profile header on one clock |
| Inbox | Activity / Messages | Switches the list | Unchanged |
| Inbox | New message | Opens the house picker | Unchanged |
| Inbox | Thread row | Opens the chat | Unchanged |
| Inbox | Notification row | Marks read and opens the related profile | Unchanged |
| Profile | Search | Opens Explore | Unchanged |
| Profile | Bell | Opens Inbox | Unchanged |
| Profile | Settings | Opens Settings | Unchanged |
| Profile | Followers / Following | Opens that list | Two soft gold filaments meet the avatar. No return line |
| Profile | Plus | Uploaded a header file | Opens the same story camera as Your Story. Publish writes the story and the profile header |
| Profile | Vision / Archive / Journal | Switches the section | Unchanged |
| Profile | Create Post | Opens the post composer | Unchanged |
| Profile | Journal entry | Static text | Button opens that post in the theater |
| Profile | Outfit Match / Garment DNA | Open those screens | Unchanged |
| Profile | Follow | Follows or unfollows | Unchanged |
| Settings | Theme, Edit Profile, Studio, Alchemy, Atelier, Earnings, Reset, Sign out | Each opens its screen or applies the theme | Unchanged |
| Verification | Tier, subscribe, restore, submit, close | Runs the demo or StoreKit path | Unchanged |
| Stories | Half taps, like, comment, mute, banner, close | Those controls | Banner collapse is ignored while Banner mode is off, so the story stays full screen |
| Dial | MODE pill | Drags along the bottom or opens the dial | Unchanged |
| Dial | Tab icons | Tap jumped the tab. Drag swapped the tab at 8% of a detent | Tap and drag share one curl. The finger follows the hub angle, one notch per gesture. The five icons are one recycle queue. A left turn sends the tab you just left to the back on the right. A right turn mirrors that and sends the tab you just left to the back on the left. The tab changes only after the fold passes halfway and the page settles. The back of the page is solid gold, and the next page shows through the peel |
| Labs | Hidden | Toggled a stored flag | Opens the Hidden rack sheet. The switch shows or hides the Explore row |
| Labs | Labs | Toggled a stored flag | Opens the Motion sheet. The slider sets `--motion` and speeds the preview bar and dial seat |
| Labs | Banner | Toggled a stored flag | Opens the Banner sheet. Off blocks banner mode |
| Labs | New | Toggled a stored flag | Opens the Sound sheet. Sound gates the whoosh and the splash ambient bed. Play whoosh previews it |
| Labs | Radial | Toggled the fan immediately | Opens a sheet whose switch still sets the mid-screen radial fan |
| Labs | Rotary | Toggled the dial immediately | Opens a sheet with the dial switch and the haptics switch |
| Labs | Ivory / Obsidian | Flipped light and dark immediately | Opens the Accent sheet: gold, ivory, rose, or cyan, plus the field and grid density |
| Splash | Stage / Slide up | Played a muted video, then entered | Faster galaxy fly-in. The thicker gold MODE badge stays centered. One upright shine crosses it for about a second, then stops. First gesture starts the looped space bed, gated by sound. MODE locking and Slide up each pulse the haptic |
