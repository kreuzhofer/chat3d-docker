# Chat3D - Product Vision

## What Is This?

Chat3D is a proof-of-concept exploring what happens when you combine natural language, AI agents, and parametric CAD. The question we're answering: **Can makers describe what they want and get tweakable, exportable 3D models without learning CAD software?**

This is about proving the art of the possible.

## The Idea

**"Describe it. Tweak it. Print it."**

Traditional CAD has a brutal learning curve. AI image generators produce pretty pictures you can't actually use. Chat3D sits in the middle—you describe a part, get parametric code with sliders, adjust dimensions until it's right, and export for 3D printing.

The magic is in the parameters. You're not stuck with what the AI gave you. You can tweak.

## Who It's For

Individual makers. People with 3D printers who know exactly what bracket, enclosure, or widget they need but don't want to spend hours in FreeCAD or learn OpenSCAD syntax.

## How It Works

```
[Describe what you want]
        ↓
[AI agent researches docs, finds examples, generates code]
        ↓
[Render → Vision model checks: "Does this look right?"]
        ↓
[If not: analyze what's wrong, modify code, repeat]
        ↓
[Sliders appear for dimensions you can adjust]
        ↓
[Export STEP/STL and print]
```

The agent isn't just prompting an LLM. It searches build123d documentation, looks at community examples, validates the code actually runs, and fixes errors automatically.

But the real magic is the **visual feedback loop**.

## Visual Iteration: The Core Innovation

LLMs are terrible at spatial reasoning. They can write syntactically correct CAD code but have no idea what it actually looks like. Ask for a "heart-shaped cover" and you might get a weird blob.

Chat3D solves this by letting the AI see its own work:

```
Generate code → Render to image → "Does this look like a heart?" 
    → "No, the curves are too sharp" 
    → Modify code → Render again → Repeat (up to 10 iterations)
```

This matters because:

1. **Complex shapes need iteration** - A "print-in-place hinge" won't work on the first try. But an AI that can see "the pin is too thick to rotate" and adjust? That's tractable.

2. **Bootstrapping without examples** - Early on, we won't have a library of good examples. Visual iteration lets the AI learn from its own output in real-time.

3. **The "aha moment"** - Users should be able to ask for something they're skeptical about ("a Raspberry Pi 5 case with a heart-shaped ventilation pattern") and watch the AI figure it out.

## Live Collaboration with the Agent

The generation process isn't a black box. It's a conversation.

The UI evolves from a simple prompt box to a **chat interface** where:

- The agent posts updates as it works: "Searching docs for hinge mechanisms...", "First attempt rendered, checking shape...", "The pin diameter looks too large, adjusting..."
- Each iteration shows the rendered image inline
- **Users can interrupt and steer**: "Actually make the heart more rounded" or "The holes need to be bigger for M3 screws"
- The agent incorporates feedback and continues iterating

This turns generation from "submit and wait" into a collaborative design session. The user stays in control while the AI does the heavy lifting.

**Current state:** The app has a simple textbox UI. This chat-based interaction is a required evolution.

## Image Input

Users can upload reference images—a photo of the thing they want to replicate, a sketch, or an existing product. The vision model uses this as context for both generation and evaluation.

## The Community Angle

When you create something good, you can optionally share it to a public gallery. The gallery surfaces the top 5 most recent shared models—simple discovery for now, search comes later.

These approved examples feed back into the AI—so the more people use it, the better it gets at generating similar things.

Your models are private by default. Sharing is always opt-in.

## What We're Proving

1. **Visual feedback loops beat one-shot generation** - The AI seeing and correcting its own output is the key insight
2. **AI can generate working parametric CAD code** - Not just meshes, actual code with adjustable parameters
3. **RAG + validation + vision creates quality** - The full agent architecture matters
4. **Community examples create a flywheel** - Good outputs improve future outputs
5. **The describe → iterate → tweak → export flow works** - It's actually useful for makers

## Current State

- Dockerized development environment
- Express API + React frontend + build123d Python service
- JWT auth, user accounts, model persistence
- Strands Agent with RAG tools (docs search, examples search, web browse, code validation)
- Parameter extraction and slider UI

## What's Next

**Near-term (UI Evolution):**
- Chat-based interface replacing simple textbox
- Streaming agent updates with inline rendered images
- User can interrupt/steer during generation
- Visual feedback loop (render → evaluate → iterate, max 10 rounds)

**Near-term (Features):**
- Image upload for reference photos/sketches
- Public gallery with top 5 shared models
- "Remix" - start from someone else's model

**Later:**
- Better 3D viewer (currently STEP → needs conversion)
- Search and categories in gallery
- Quick mode vs "get it right" mode toggle
- Eventually: public hosted version

## Technical Principles

- **Accuracy over speed** - Invest tokens to get it right, especially for complex shapes
- **Show the work** - Users should see what the agent is doing (iterations, corrections)
- **Fail gracefully** - When generation fails, explain why
- **Open formats** - STEP, STL, 3MF. No lock-in.
- **Start simple, improve** - Single-part designs first, complexity comes from the library growing

## What This Isn't

- A business (yet)
- A competitor to anything
- A replacement for real CAD software
- A general-purpose AI assistant

---

*An experiment in making parametric 3D modeling accessible through natural language.*
