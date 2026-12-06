# Write the UNIPROG3 test jobs (TONES1, TXRX, HICH, ZONE2) as .FRQ files into argv[1] (default .).
import os, sys
OUT = sys.argv[1] if len(sys.argv) > 1 else "."
TONES="67.0 71.9 74.4 77.0 79.7 82.5 85.4 88.5 91.5 94.8 97.4 100.0 103.5 107.2 110.9 114.8 118.8 123.0 127.3 131.8 136.5 141.3 146.2 151.4 156.7 162.2 167.9 173.8 179.9 186.2 192.8 203.5 210.7 218.1 225.7 233.6 241.8 250.3".split()
def hdr(name):
    L=[name.ljust(32),"KG107".ljust(32),"WEBCPSKG".ljust(32),"001".ljust(32),"AUTO".ljust(32),"LOW".ljust(32),"07-12-2026".ljust(32),"1.5".ljust(26),"NO LIMIT".ljust(32),"21.6".ljust(32),"64".ljust(32),"KG2BIN".ljust(32)]
    return L
def ch(n,tx,rx,ttx="",trx=""):
    return [str(n).ljust(9),tx.ljust(9),rx.ljust(9),ttx.ljust(9),trx.ljust(9)]
def f(khz): return "%d.%03d"%(khz//1000,khz%1000)
def write(name,rows):
    lines=hdr(name)
    for r in rows: lines+=ch(*r)
    open(os.path.join(OUT, name+".FRQ"),"wb").write(("\r\n".join(lines)+"\r\n").encode())
write("TONES1",[(i,f(146000+25*i),f(146000+25*i),TONES[i-1]) for i in range(1,39)])
write("TXRX",[(i,f(147000+25*i),f(147000+25*i),TONES[38-i],TONES[i-1]) for i in range(1,39)])
write("HICH",[(i,f(145000+25*i),f(145000+25*i),TONES[i-62],"") for i in range(90,100)])
write("ZONE2",[(98,"146.500","146.500","88.5"),(99,"146.525","146.525","91.5"),(100,"146.550","146.550","94.8"),(101,"146.575","146.575","97.4")])
