# Type keys into the X display given as argv[1] with XTest (no xdotool needed).
# usage: keys.py :99 TOKEN...  where TOKEN is plain text, {Key}, {C-Key}, {S-Key} or {sleep:SECONDS}
import ctypes, sys, time
x=ctypes.cdll.LoadLibrary("libX11.so.6"); t=ctypes.cdll.LoadLibrary("libXtst.so.6")
x.XOpenDisplay.restype=ctypes.c_void_p; x.XStringToKeysym.restype=ctypes.c_ulong
d=ctypes.c_void_p(x.XOpenDisplay(sys.argv[1].encode()))
if not d.value: sys.exit("cannot open display " + sys.argv[1])
def kc(name): return x.XKeysymToKeycode(d, ctypes.c_ulong(x.XStringToKeysym(name.encode())))
SH=kc("Shift_L"); CT=kc("Control_L")
names={' ':'space','.':'period','-':'minus','\n':'Return','_':'underscore'}
def press(name, mods=()):
    for m in mods: t.XTestFakeKeyEvent(d,m,True,0)
    k=kc(name); t.XTestFakeKeyEvent(d,k,True,0); x.XFlush(d); time.sleep(0.05)
    t.XTestFakeKeyEvent(d,k,False,0)
    for m in mods: t.XTestFakeKeyEvent(d,m,False,0)
    x.XFlush(d); time.sleep(0.12)
# args: tokens; {Key} or {C-Key} or {S-Key} or {sleep:n}; plain text typed
for a in sys.argv[2:]:
    if a.startswith('{') and a.endswith('}'):
        k=a[1:-1]
        if k.startswith('sleep:'): time.sleep(float(k[6:])); continue
        mods=[]
        while k[:2] in('C-','S-'):
            mods.append(CT if k[0]=='C' else SH); k=k[2:]
        press(k,mods)
    else:
        for ch in a:
            if ch.isupper(): press(ch.lower(),[SH])
            else: press(names.get(ch,ch))
