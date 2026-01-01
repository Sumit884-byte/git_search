# 📡 Repo Radar

**Repo Radar** is a premium, high-performance GitHub repository search engine that combines **Semantic Vector Search** with traditional keyword matching. It helps you discover tools, frameworks, and APIs with human-like understanding of your intent.

![Repo Radar Background](https://plus.unsplash.com/premium_photo-1676637656166-cb7b3a43b81a?q=80&w=1032&auto=format&fit=crop&ixlib=rb-4.1.0&ixid=M3wxMjA3fDB8MHxwaG90by1wYWdlfHx8fGVufDB8fHx8fA%3D%3D)

## ✨ Features

- **🧠 Semantic Search**: Powered by TensorFlow.js and the Universal Sentence Encoder. Search by meaning (e.g., "AI that runs locally") instead of just exact words.
- **⚡ Hybrid Matching**: Combines vector similarity with multi-keyword scoring for highly relevant results.
- **🛠️ Tech Stack Filtering**: Filter results by specific languages or technologies (React, Python, Go, etc.) with strict prioritization.
- **📅 Recency Prioritization**: Toggle "Prioritize New" to see the latest updated projects first.
- **💡 AI Project Idea Generator**: Powered by Google Gemini 2.0 Flash AI. Generates creative project ideas using your search results. Falls back to template ideas if no API key provided.
- **🔍 Product Hunt Integration**: Search Product Hunt directly to validate and discover similar products.
- **🤖 Gemini API Support**: Optional Google Gemini API key for intelligent idea generation based on your search results.
- **🎨 Premium UI**: A glassmorphism-inspired interface with fluid animations, interactive hover states, and a dedicated Dark Mode.
- **🔒 Secure Token Management**: Icon-only design for GitHub Access Token and Gemini API Key. Auto-saved to `localStorage` for convenience.
- **📱 Mobile Optimized**: Completely responsive design that adapts from high-end monitors to smartphones.

## 🚀 Getting Started

### Prerequisites

- A modern web browser.
- (Optional) A [GitHub Personal Access Token](https://github.com/settings/tokens) to increase API rate limits.
- (Optional) A [Google Gemini API Key](https://aistudio.google.com/app/apikey) for AI-powered project idea generation.

### Installation

1. Clone the repository:
   ```bash
   git clone https://github.com/Sumit884-byte/git_search.git
   ```
2. Navigate to the project directory:
   ```bash
   cd git_search
   ```
3. Start a local server:
   ```bash
   npx serve
   ```
   Or use Python:
   ```bash
   python3 -m http.server 8000
   ```
   Or open `index.html` directly in your browser.
   
4. Open your browser and visit `http://localhost:3000` (for `npx serve`) or `http://localhost:8000` (for Python).

## 🛠️ Tech Stack

- **Core**: Vanilla JavaScript (ES6+), HTML5, CSS3
- **AI/ML**: [TensorFlow.js](https://www.tensorflow.org/js) & [Google Gemini 2.0 Flash](https://ai.google.dev/)
- **Model**: [Universal Sentence Encoder](https://github.com/tensorflow/tfjs-models/tree/master/universal-sentence-encoder)
- **Icons**: [Lucide Icons](https://lucide.dev/)
- **Icons (Dev)**: [Simple Icons](https://simpleicons.org/) for tech stack badges.

## 💡 How it Works

The engine uses a tiered sorting system to ensure the most relevant results appear first.

### Project Idea Generator

After searching and finding relevant repositories, you can generate AI-powered project ideas:

1. **Generate Ideas**: Click the "💡 Generate Project Ideas" button when you have at least 2 search results
2. **AI-Powered (Optional)**: If you provide a Gemini API key, ideas are generated using Google Gemini 2.0 Flash AI for intelligent, contextual suggestions
3. **Template Fallback**: Without a Gemini key, the app uses 12 unique idea templates for creative combinations
4. **Explore Ideas**: Use the "Next Idea" button to cycle through multiple concepts
5. **Validate on Product Hunt**: Click "Search on Product Hunt" to research market viability

**Gemini AI Mode:**
- Provides context-aware, AI-generated project ideas
- Analyzes actual repository features and capabilities
- Generates 5+ unique ideas per search
- Requires [Google Gemini API Key](https://aistudio.google.com/app/apikey)

**Template Mode (No API Key):**
- 12 diverse idea templates
- Combines repositories creatively
- Works offline
- Includes platform concepts, tools, AI assistants, and more

### ⚖️ Sorting & Conflict Resolution

When multiple sorting mechanisms are active, Repo Radar follows a strict **Precedence Hierarchy** to resolve conflicts:

1.  **Tech Stack Priority (Top Level)**: If you've entered a Tech Stack filter (e.g., "React, Go"), repositories matching more of these keywords are strictly prioritized above everything else.
2.  **Relevance Score**:
    *   **Vector Search ON**: A composite score is calculated: `(Semantic % * 0.6) + (Keyword Match Count * 0.4)`. To prevent tiny fluctuations from burying high-quality results, we only use this as a tie-breaker if the scores differ by more than **0.1%**.
    *   **Vector Search OFF**: Results are sorted purely by the number of unique keyword matches.
3.  **Recency (Prioritize New)**: If two repos have similar relevance, the one created more recently moves to the top (if enabled).
4.  **Popularity Tier**: If there is still a tie, the engine looks at **Forks** first, then **Stars**.
5.  **Final Tie-breaker**: The last updated date (`pushed_at`) is used as a final verification.

**What happens if vectors and keywords disagree?**
Repo Radar uses a "Weighted Composite" approach. Semantic search handles the "vibe" and intent, while keywords ensure technical accuracy. This prevents a "perfect" keyword match from being buried by a "vaguely similar" semantic match, and vice versa.

## 👤 Author

**Sumit Mishra**
- X (Twitter): [@Sumitgdrq](https://x.com/Sumitgdrq)
- GitHub: [@Sumit884-byte](https://github.com/Sumit884-byte)

## 📄 License

This project is open-source and available under the MIT License.
