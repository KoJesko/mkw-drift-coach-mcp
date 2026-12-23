# Records the spoken cues with the Kokoro voice model (Apache 2.0). Usage: python make-voice.py <output folder> [cue ...]
import sys, wave, numpy as np, torch
from huggingface_hub import hf_hub_download
from kokoro import KModel
torch.set_num_threads(4)
WORDS = {"softer": "sˈɔftəɹ!", "early": "ˈɜɹli!", "late": "lˈAt!", "hold-it": "hˈOld ɪt!", "lower": "lˈOəɹ!", "missed-it": "mˈɪst ɪt!", "now": "nˈW!", "flip": "flˈɪp!", "abort": "əbˈɔɹt!", "straight": "stɹˈAt!", "aim-left": "ˈAm lˈɛft!", "aim-right": "ˈAm ɹˈIt!", "go-left": "ɡˌO lˈɛft!", "go-right": "ɡˌO ɹˈIt!", "ease": "ˈiz ˈɔf!", "car": "kˈɑɹ!", "map": "mˈæp!", "blue": "blˈu!", "3": "θɹˈi!", "2": "tˈu!", "1": "wˈʌn!"}
if len(sys.argv) > 2: WORDS = {k: WORDS[k] for k in sys.argv[2:]}
repo = "hexgrad/Kokoro-82M"; model = KModel(repo_id=repo).to("cpu").eval(); pack = torch.load(hf_hub_download(repo, "voices/af_heart.pt"), weights_only=True)
for cue, ph in WORDS.items():
    a = model(ph, pack[len(ph) - 1], 1.45 if cue in "321" else 1.15).detach().cpu().numpy().squeeze(); loud = np.where(np.abs(a) > 0.03 * np.abs(a).max())[0]
    a = a[max(0, loud[0] - 120): loud[-1] + 1200]; a = np.tanh(2.0 * a / np.abs(a).max()); a = a / np.abs(a).max() * 0.95   # trim silence, make it cut through game audio
    with wave.open(f"{sys.argv[1]}/{cue}.wav", "wb") as w: w.setnchannels(1); w.setsampwidth(2); w.setframerate(24000); w.writeframes((a * 32767).astype("<i2").tobytes())
    print(cue, f"{len(a) / 24000:.2f}s")
