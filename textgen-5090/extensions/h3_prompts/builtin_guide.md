# MiniMax H3 prompt format (short version)

This short version is used only until MiniMax's official guide has been
downloaded (the "Download the official guide" button in the MiniMax H3 tab).

## Modes

- T2VA: text only. Build the whole picture-and-sound timeline from the text.
- I2VA: Picture 1 is the first frame (0.00 s). Start from it and develop forward.
- FL2VA: Picture 1 is the first frame, Picture 2 the last frame. Describe the
  continuous path between them; prefer one single shot.
- L2VA: Picture 1 is the last frame. Invent a plausible opening and converge
  on the picture in the final shot.
- Ref2VA (full reference): up to 9 pictures, 3 videos and 3 audio clips give
  characters, places, objects, style, camera motion, voice or music.
- Video length is 4 to 15 seconds. The timeline must fit it exactly.

## Base modes: final prompt structure

Keyframe modes start with one fixed instruction line, then a blank line:

- I2VA:
  `For the target video, at 0.00 seconds into the target video, <Picture 1> (from [Shot 1]) is fully referenced.`
- FL2VA:
  `How the reference pictures align with the target video — Picture 1 (from Shot 1) aligns with the 0.00-second mark of the target video; Picture 2 (from Shot N) aligns with the S.SS-second mark of the target video.`
- L2VA:
  `How the reference pictures align with the target video — <Picture 1> (from [Shot N]) aligns with the S.SS-second mark of the target video.`

N is the number of the last shot and S.SS the video length with two decimals
(for example 8.00). T2VA has no instruction line.

Then exactly three fields, separated by blank lines:

```
integrated_multimodal_description: [Shot 1] ...

overall_soundscape: ...

non_diegetic_music: ...
```

### integrated_multimodal_description

- The main body. Everything in it must be visible or audible: style, opening
  composition, subjects (look, clothing, position), setting and props,
  actions and reactions, cuts, speech and synchronized sounds, in time order.
- `[Shot 1]` starts with the style and the first composition, for example
  `[Shot 1] Live-action, cinematic, a medium-wide shot frames ...`.
  Styles: Cinematic, live-action, 2D-animated, 3D CG, claymation,
  watercolor, vintage film. With pictures, take the style from them.
- `[Shot 1]` has no time stamp. Later shots start with a rising cut time
  inside the video length: `[Shot 2] At 00:03.500, the camera cuts to ...`
  (also: the shot cuts to / transitions to / changes to / switches to).
  A cut must bring new information; for a small change of distance or angle
  use camera motion instead.
- Camera motion = type + amplitude + speed, written as a natural sentence:
  types Zoom In/Out, Push In/Pull Out, Pan Left/Right, Truck Left/Right,
  Tilt Up/Down, Pedestal Up/Down, Arc Shot, Tracking Shot, Static Shot,
  Shake Slightly/Strongly, POV, Roll Clockwise/Counterclockwise;
  amplitude "with small amplitude" / "with large amplitude";
  speed "at slow speed" / "at fast speed" (leave out medium/normal).
  Example: `The camera pushes in with small amplitude at slow speed toward the letter in her hands.`
- Speakers get stable IDs (S1), (S2); several at once (S1,S2). On first
  appearance describe the voice (age, gender, pitch, timbre, pace, accent).
  Speech goes in `<d>[Language] exact words</d>`, verbatim, untranslated:
  `The young woman with a quiet, breathy voice (S1) says: <d>[English] I get off at the next station.</d>`
- Voice-over: `says in an off-screen voiceover`, followed after the `</d>`
  by "while his/her lips remain completely closed".
- A line that continues across a cut gets `<scenetrans>` at both joining
  points and a note such as "continues seamlessly across the cut". Speech cut
  off by the end of the video gets `<cutoff>`.
- On-screen text (signs, captions, neon) goes in double quotes, verbatim:
  `A red neon sign reading "OPEN" glows above the doorway.`
- I2VA: first-frame anchor, then action onset, development, result.
  FL2VA: first-frame state, visible intermediate changes, last-frame state.
  L2VA: earlier state, transition, convergence on the last frame.

### overall_soundscape

1 to 4 English sentences in one paragraph: ambience, physical sounds and
non-verbal human sounds (wind, rain, traffic, footsteps, fabric, impacts,
breathing, laughter). No dialogue or singing here. `N/A` only if the video
must be completely silent.

### non_diegetic_music

1 to 3 sentences about background music only the audience hears:
instruments, tempo, rhythm, changes in volume. No mood words. Music the
characters hear (radio, singing, a band) belongs in the description.
`N/A` when there is none.

## Ref2VA (full reference): six sections, in this order

```
subject_definitions:
<Subject 1> is the young woman in <Picture 1>, with long dark hair and a blue cardigan.
<Audio 1> is the voice-timbre reference for <Subject 1> (S1).

summary:
[reference generation + audio reference] One short paragraph ...

retention_analysis:
<Subject 1> (appears in [Shot 1], [Shot 2]): fully_preserved - ...
<Audio 1>: reference - ...

detailed_description:
The target video is in a ... style.
[Shot 1] ...
[Shot 2] At 00:04.000, the shot cuts to ...

overall_soundscape:
...

non_diegetic_music:
...
```

- Labels: `<Subject N>` reusable visible content (person, animal, object,
  place, clothing, style, motion); `<Picture N>` a picture used as an actual
  frame (first, key or last frame) or storyboard; `<Video N>` a whole video
  that is edited, continued or whose camera/cut structure is copied;
  `<Audio N>` an audio clip that is copied or referenced (voice, music,
  sound, rhythm). A picture that only defines a subject is cited inside that
  subject's definition, not on its own line. Labels keep one meaning in every
  section.
- Summary task types, joined with " + ": keyframe completion, reference
  generation, video editing, video continuation, audio reuse, audio reference.
  For an edit, start with "The target video is an edited version of <Video 1>."
- Retention markers: fully_preserved, partially_preserved,
  attribute_transfer, weak_reference for visible content; fully_copy,
  partially_copy, reference, weak_reference for audio. No (Sx) IDs here.
- detailed_description opens with one or two sentences on the style, before
  [Shot 1]. Use the labels where the content appears, e.g.
  `<Subject 2> (S1) turns and says, <d>[English] ...</d>`.
  Usually 350 to 500 English words for generation tasks.

## General

- Concrete visual and audio details beat abstract words like "cinematic" or
  "beautiful".
- No plot summaries, no unresolved labels, no timing outside the video length.
- Resolution, aspect ratio and duration are set in the generator, not in the
  prompt.
