#!/usr/bin/env python3
"""
Replays the app's intraday rules on REAL intraday bars -> data/intraday_proof.csv (read by NightCalls.parseProof).
    python3 tools/intraproof.py BARS_DIR data/intraday_proof.csv
BARS_DIR holds bars_60m.csv.gz (~2 years) and bars_5m.csv.gz (~60 days) from tools/intrabars.py.
WORST_R counts the stop first whenever the order inside a bar is unknown; BEST_R counts the target first.
PASS = 1 only when the worst case still makes money, after 0.15% costs, in BOTH halves of the hourly history AND on the
5-minute bars, with enough trades. Rules and sides without PASS never make a call in the app.
"""
import pandas as pd,numpy as np,sys
from numba import njit
@njit
def walk(o,h,l,c,m,a,b,L,tr,st,tg,m0,opt):
    # returns entry,exit
    e=np.nan
    for i in range(a,b):
        if m[i]>=915 and not np.isnan(e): return e,o[i]
        if m[i]<m0: continue
        ent=False
        if np.isnan(e):
            if m[i]>=870: return np.nan,np.nan   # no new entry after 14:30
            if np.isnan(tr) or L*(o[i]-tr)>=0: e=o[i]
            elif (L>0 and h[i]>=tr) or (L<0 and l[i]<=tr): e=tr; ent=True
            else: continue
        elif L*(o[i]-st)<=0: return e,o[i]
        elif L*(o[i]-tg)>=0: return e,o[i]
        lo=l[i] if L>0 else -h[i]; hi=h[i] if L>0 else -l[i]; S=L*st; T=L*tg; cl=L*c[i]
        hs=lo<=S; ht=hi>=T
        if ent:  # path before entry unknown
            if opt:
                if ht: return e,tg
                if cl<=S: return e,st
            else:
                if hs: return e,st
                if ht: return e,tg
        else:
            if hs and ht: return (e,tg) if opt else (e,st)
            if hs: return e,st
            if ht: return e,tg
    return e,c[b-1]
def daily(b):
    g=b.groupby(['s','day'],sort=True)
    d=g.agg(o=('o','first'),h=('h','max'),l=('l','min'),c=('c','last'),n=('o','size'),m0=('m','first')).reset_index()
    sz=g.size().values; d['b']=np.cumsum(sz); d['a']=d.b-sz
    return d
def feats(d):
    G=d.groupby('s',sort=False); pc=G.c.shift(1)
    tr=np.maximum(d.h-d.l,np.maximum((d.h-pc).abs(),(d.l-pc).abs())).fillna(d.h-d.l)
    d['atr']=tr.groupby(d.s,sort=False).transform(lambda x:x.ewm(alpha=1/14,adjust=False,min_periods=14).mean())
    for w in (20,50): d[f's{w}']=G.c.transform(lambda x:x.rolling(w).mean())
    rg=d.h-d.l; d['nr7']=(rg>0)&(rg<rg.groupby(d.s,sort=False).transform(lambda x:x.shift(1).rolling(6).min()))
    d['ins']=(d.h<G.h.shift(1))&(d.l>G.l.shift(1))
    for k in ('o','h','l','c','a','b','day'): d['n'+k]=G[k].shift(-1)
    return d
def signals(d):
    """rows: idx, rule, L, trigger, stop, target"""
    R=[]; c,h,l,a=d.c.values,d.h.values,d.l.values,d.atr.values; buf=np.maximum(.05,c*.0005)
    ok=(a>0)&d.s50.notna().values&d.nb.notna().values&(c>=50); up=c>d.s50.values
    def add(rule,mask,L,t,s,g): 
        i=np.where(mask&ok)[0]; R.append(pd.DataFrame({'i':i,'rule':rule,'L':L,'t':t[i],'s':s[i],'g':g[i]}))
    mid=(h+l)/2; nr=d.nr7.values; ins=d.ins.values
    for nm,m in (('nr7',nr&~ins),('nr7id',nr&ins)):
        t=h+buf; add(nm,m&up,1,t,mid,t+2*(t-mid)); t=l-buf; add(nm,m&~up,-1,t,mid,t-2*(mid-t))
    p=(h+l+c)/3; bc=(h+l)/2; tc=2*p-bc; top=np.maximum(bc,tc); bot=np.minimum(bc,tc); cp=abs(tc-bc)/c*100
    s20=d.s20.values;s50=d.s50.values
    t=h+buf;s=bot-buf; add('cpr',(cp<=.15)&(c>top)&(c>s20)&(t-s<=a),1,t,s,t+2*(t-s))
    t=l-buf;s=top+buf; add('cpr',(cp<=.15)&(c<bot)&(c<s20)&(s-t<=a),-1,t,s,t-2*(s-t))
    pos=(c-l)/np.where(h>l,h-l,np.nan); ap=a/c*100; v=(ap>=1.5)&(ap<=6)
    t=h+buf; add('pdh',v&(c>s20)&(s20>s50)&(pos>=.7),1,t,t-.5*a,t+a)
    t=l-buf; add('pdh',v&(c<s20)&(s20<s50)&(pos<=.3),-1,t,t+.5*a,t-a)
    no=d.no.values; g=no/c-1; cal=(ap<2.5)&(abs(c-s20)<a)
    add('gapfade',cal&(g>=.003)&(g<=.01),-1,np.full(len(c),np.nan),2*no-c,c)
    add('gapfade',cal&(g<=-.003)&(g>=-.01),1,np.full(len(c),np.nan),2*no-c,c)
    t=no+.1*a;s=no-.3*a; add('gapgo',(c>s20)&(s20>s50)&(no>=c*1.015)&(no>h),1,t,s,t+2*(t-s))
    return pd.concat(R,ignore_index=True)
def run(b,d,S,m0,cost=.0015):
    o,h,l,c,m=(b[k].to_numpy() for k in ['o','h','l','c','m'])
    A=d.na.to_numpy(float);B=d.nb.to_numpy(float); out=[]
    for i,L,t,s,g in zip(S.i.values,S.L.values,S.t.values,S.s.values,S.g.values):
        r=[]
        for opt in (False,True):
            e,x=walk(o,h,l,c,m,int(A[i]),int(B[i]),L,t,s,g,m0,opt)
            rk=abs(e-s); r+= [e, L*(x/e-1)-cost, (L*(x-e)-cost*e)/rk if rk>0 else np.nan]
        out.append(r)
    X=pd.DataFrame(out,columns=['e','pw','Rw','e2','pb','Rb']); return pd.concat([S.reset_index(drop=True),X[['e','pw','Rw','pb','Rb']]],axis=1)
COST=.0015
def load(p):
    b=pd.read_csv(p,names=['s','t','o','h','l','c','v']); x=b.t+19800   # IST
    b['day']=x//86400; b['m']=x%86400//60
    return b
def replay(b,m0):
    b=b[~b.s.str.startswith('^')].drop_duplicates(['s','t']).sort_values(['s','t'],kind='stable').reset_index(drop=True)
    d=daily(b); v=(b.c*b.v).groupby([b.s,b.day]).sum().values/1e7
    d['to20']=pd.Series(v).groupby(d.s,sort=False).transform(lambda x:x.rolling(20,min_periods=10).mean()).values
    d=feats(d); S=signals(d); S=S[d.to20.values[S.i]>=25]
    T=run(b,d,S,m0,COST); T['day']=d.nday.values[T.i]
    return T[T.e.notna()&(T.pw.abs()<.25)&np.isfinite(T.Rw)&(T.Rw.abs()<50)]
if __name__=='__main__':
    src,out=sys.argv[1],sys.argv[2]
    H=replay(load(src+'/bars_60m.csv.gz'),555); F=replay(load(src+'/bars_5m.csv.gz'),555)
    if len(H)<20000: sys.exit(f'only {len(H)} hourly trades: file not written')
    mid=np.median(H.day.unique()); rows=[]
    for (r,L),x in H.groupby(['rule','L']):
        f=F[(F.rule==r)&(F.L==L)]; a,b=x[x.day<=mid],x[x.day>mid]
        ok=min(len(a),len(b))>=150 and len(f)>=30 and min(a.pw.mean(),b.pw.mean(),f.pw.mean(),a.Rw.mean(),b.Rw.mean())>0
        rows.append([r,'BUY' if L>0 else 'SELL',len(x),round((x.pw>0).mean()*100,1),round(x.Rw.mean(),3),round(x.Rb.mean(),3),int(ok),round(x.pw.mean()*100,3),round(x.pb.mean()*100,3),len(f),round(f.pw.mean()*100,3),round(f.pb.mean()*100,3)])
    R=pd.DataFrame(rows,columns='RULE,SIDE,N,WIN,WORST_R,BEST_R,PASS,WORST_PCT,BEST_PCT,N5,WORST5_PCT,BEST5_PCT'.split(','))
    print(R.to_string(index=False)); R.to_csv(out,index=False,lineterminator='\n')
