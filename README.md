# 📡 Repo Radar

**Repo Radar** is a premium, high-performance GitHub repository search engine that combines **Semantic Vector Search** with traditional keyword matching. It helps you discover tools, frameworks, and APIs with human-like understanding of your intent.

![Repo Radar Background](https://images.unsplash.com/photo-1618401471353-b98aadebc25a?q=80&w=2000&auto=format&fit=crop)

## ✨ Features

- **🧠 Semantic Search**: Powered by TensorFlow.js and the Universal Sentence Encoder. Search by meaning (e.g., "AI that runs locally") instead of just exact words.
- **⚡ Hybrid Matching**: Combines vector similarity with multi-keyword scoring for highly relevant results.
- **🛠️ Tech Stack Filtering**: Filter results by specific languages or technologies (React, Python, Go, etc.) with strict prioritization.
- **📅 Recency Prioritization**: Toggle "Prioritize New" to see the latest updated projects first.
- **🎨 Premium UI**: A glassmorphism-inspired interface with fluid animations, interactive hover states, and a dedicated Dark Mode.
- **🔒 Secure Token Management**: Optional GitHub Access Token support with auto-saving to `localStorage` to bypass API rate limits.
- **📱 Mobile Optimized**: Completely responsive design that adapts from high-end monitors to smartphones.

## 🚀 Getting Started

### Prerequisites

- A modern web browser.
- (Optional) A [GitHub Personal Access Token](https://github.com/settings/tokens) to increase rate limits.

### Installation

1. Clone the repository:
   ```bash
   git clone https://github.com/Sumit884-byte/git_search.git
   ```
2. Open `index.html` in your browser.
   *Alternatively, use a local server like `npx serve` or Live Server.*

## 🛠️ Tech Stack

- **Core**: Vanilla JavaScript (ES6+), HTML5, CSS3
- **AI/ML**: [TensorFlow.js](https://www.tensorflow.org/js)
- **Model**: [Universal Sentence Encoder](https://github.com/tensorflow/tfjs-models/tree/master/universal-sentence-encoder)
- **Icons**: [Lucide Icons](https://lucide.dev/)
- **Icons (Dev)**: [Simple Icons](https://simpleicons.org/) for tech stack badges.

## 💡 How it Works

1. **Keyword Scoring**: Every result is analyzed for specific keyword density and unique matches.
2. **Semantic Embedding**: If enabled, your query is converted into a 513-dimensional vector. We then calculate the **Cosine Similarity** against the repository descriptions in real-time.
3. **Composite Ranking**: Results are ranked using a weighted formula of semantic score, keyword relevance, star count, and fork count.

## 👤 Author

**Sumit Mishra**
- X (Twitter): [@Sumitgdrq](https://x.com/Sumitgdrq)
- GitHub: [@Sumit884-byte](https://github.com/Sumit884-byte)

## 📄 License

This project is open-source and available under the MIT License.
