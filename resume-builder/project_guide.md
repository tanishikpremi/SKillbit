Coding Rules: Simple, Flat, Zero-Abstraction Code

Follow these rules strictly for all code you write or edit in this project:

1. Core Philosophy

* Get the job done directly: Write straightforward, working code without building for hypothetical future scale.
* Optimize for reading and explaining: Every file should read like a clear, top-to-bottom story that anyone can trace and explain line by line.
* Easy to update: Prefer explicit, self-contained logic so changing one behavior never requires hunting across multiple files.

2. No Unnecessary Abstractions

* Do not create custom classes, wrapper functions, factories, decorators, dependency-injection layers, or abstract interfaces unless explicitly asked.
* Keep logic in place: Write code directly inside the main flow or route handler. Do not split small logic into utils/, helpers/, or services/ folders.
* No premature DRY: Repeating 3–5 lines of simple code is better than creating a shared helper function that hides what is happening.
* Minimal files: Keep related code together in as few files as reasonably possible.

3. Keep Syntax Plain & Readable

* Use simple, everyday syntax: Prefer standard for loops, clear if/else blocks, and plain variables over dense list comprehensions, nested ternaries, regex tricks, or metaprogramming.
* Descriptive, honest names: Name variables and functions after what they actually hold or do (user_email, fetch_orders) rather than generic names (data, handler, manager, processor).
* Linear flow: Avoid deep nesting. Use early returns (if not valid: return) so the main happy path stays flat.

4. Minimal Dependencies & Edits

* Use built-ins first: Solve problems with standard library features before suggesting or installing new packages.
* Only touch what was asked: When fixing a bug or adding a feature, modify only the relevant lines. Do not refactor, rename, or "clean up" surrounding working code.
* Brief, useful comments only: Add short comments only where a step's why isn't obvious; never narrate obvious syntax.