# SalesAssist AI

SalesAssist is a local voice-assistance prototype for a person listening to a sales conversation. It listens to the computer’s playback audio, detects spoken questions, and prints suggested answers in the operator’s terminal.

## How it works

1. PyAudio reads a system-audio input named **Stereo Mix** or **What U Hear** as 16 kHz mono PCM. The main script buffers about seven seconds at a time and transcribes each window with Whisper `base`.
2. Punctuation, phrase patterns and spaCy rules identify likely questions. Other transcript windows accumulate as temporary context for the Gemini fallback.
3. LlamaIndex loads documents from `data/`, preprocesses them and builds a semantic index and a keyword index. Each retriever returns up to five matches. The query engine uses their intersection with LlamaIndex’s default storage.
4. The terminal displays the transcription and answer. A literal `Empty Response` triggers a Gemini request using the question and preceding transcript context.

`integration2.py` is the main entry point. `audiotry2.py` is an audio-only smoke check. `llama2.py` is a standalone model-download experiment. ChromaDB appears in the dependency list. The main script does not configure it or expose a web API.

## Running the prototype

Use a disposable environment on a Windows machine with a supported loopback audio device. Enable Stereo Mix or What U Hear in the system recording settings.

```powershell
git clone https://github.com/KushagraaWadhwa/SalesAssist-AI.git
cd SalesAssist-AI
python -m venv .venv
.\.venv\Scripts\Activate.ps1
python -m pip install -r requirements.txt
python -m pip install pyaudio numpy nltk spacy google-generativeai
python -m spacy download en_core_web_sm
python -c "import nltk; nltk.download('stopwords')"
python audiotry2.py
```

For the full pipeline, place synthetic or approved reference documents in `data/`, set `GEMINI_API_KEY` in your shell, then run `python integration2.py`. The script uses legacy Gemini model identifiers, so verify provider compatibility before attempting the full run.

## Prototype limits

Audio capture, transcription and retrieval share one blocking loop. Questions may span audio windows, and the current keyword/vector intersection can miss relevant documents. End-to-end latency and answer accuracy have yet to be baselined with a reproducible benchmark. Use approved test audio and documents. The pipeline can send text to Gemini, and both transcripts and responses may appear in local output.
