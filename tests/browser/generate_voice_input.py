"""Generate only synthetic test audio; never capture a microphone."""
import math
import struct
import sys
import wave

rate=48000
with wave.open(sys.argv[1], "wb") as w:
    w.setparams((1, 2, rate, 0, "NONE", "not compressed"))
    # Quiet lead-in, fluctuating tone, enough silence for VAD turn completion.
    samples=bytearray()
    for i in range(rate*7):
        t=i/rate
        a=5000*(.75+.25*math.sin(2*math.pi*4*t)) if 1<t<2.7 else 0
        samples.extend(struct.pack("<h", int(a*math.sin(2*math.pi*220*t))))
    w.writeframes(samples)
