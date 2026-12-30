// Test-only Python examples. Never included in the runtime package.
const attention = `
from math import exp,sqrt
def attention(Q,K,V):
    out=[]
    for i,q in enumerate(Q):
        dots=[sum(a*b for a,b in zip(q,k))/sqrt(len(q)) for k in K[:i+1]]
        weights=[exp(d-max(dots)) for d in dots]
        out.append([sum(w*x for w,x in zip(weights,col))/sum(weights) for col in zip(*V)])
    return out
`;
export const solutions: Record<string, string> = {
  loss: `
def solve(case):
    x,y,w,r,n=[case[k] for k in ('x','y','w','rate','steps')]
    mse=lambda a:sum((a*t-b)**2 for t,b in zip(x,y))/len(x)
    grad=lambda a:2*sum((a*t-b)*t for t,b in zip(x,y))/len(x)
    h=1e-5
    start=[mse(w),grad(w),(mse(w+h)-mse(w-h))/(2*h)]
    for _ in range(n):
        w-=r*grad(w)
    return start+[w,mse(w)]
`,
  autodiff: `
def solve(case):
    nodes=case['inputs'][:]
    for op,i,j in case['ops']:
        nodes.append(nodes[i]+nodes[j] if op=='+' else nodes[i]*nodes[j])
    grads=[0]*len(nodes)
    grads[-1]=1
    for offset,(op,i,j) in enumerate(reversed(case['ops']),1):
        grads[i]+=grads[-offset]*(1 if op=='+' else nodes[j])
        grads[j]+=grads[-offset]*(1 if op=='+' else nodes[i])
    return [nodes[-1]]+grads[:len(case['inputs'])]
`,
  mlp: `
from math import tanh,exp
import random
def solve(case):
    rng=random.Random(case['seed'])
    units=[[rng.uniform(-1,1) for _ in range(4)] for _ in range(5)]
    bias=0
    for epoch in range(500):
        for x,y,t in case['examples']:
            h=[tanh(a*x+b*y+c) for a,b,c,w in units]
            z=bias+sum(u[-1]*v for u,v in zip(units,h))
            d=0.15*(1/(1+exp(-z))-t)
            bias-=d
            for u,v in zip(units,h):
                dh=d*u[3]*(1-v*v)
                u[0]-=dh*x
                u[1]-=dh*y
                u[2]-=dh
                u[3]-=d*v
    return units+[bias]
`,
  bigram: `
from collections import Counter
from math import log
def solve(case):
    s,t=case['train'].split(),case['test'].split()
    pairs=Counter(zip(s,s[1:]))
    count=Counter(s[:-1])
    n=len(set(s))
    return [n,-sum(log((pairs[a,b]+1)/(count[a]+n)) for a,b in zip(t,t[1:]))/(len(t)-1)]
`,
  attention:
    attention +
    `
def solve(case):
    return attention(case['q'],case['k'],case['v'])
`,
  decoder:
    attention +
    `
def solve(case):
    x=case['x']
    z=[[a+b for a,b in zip(u,v)] for u,v in zip(x,attention(x,x,x))]
    h=[[v+max(v,0) for v in row] for row in z]
    w=[0]*len(x[0])
    b=0
    for _ in range(150):
        for r,y in zip(h,case['targets']):
            z=b+sum(a*c for a,c in zip(w,r))
            d=0.1*(1/(1+exp(-z))-y)
            b-=d
            w=[a-d*c for a,c in zip(w,r)]
    return [h,w,b]
`,
  research: `
from collections import defaultdict,Counter
def solve(case):
    rows=[r for a,b in case['pairs'] for r in ((a,b),(b,a))]
    def score(key):
        counts=defaultdict(Counter)
        for x,y in rows:
            counts[key((x,y))][x>y]+=1
        return sum(max(c.values()) for c in counts.values())/len(rows)
    a,b=score(sum),score(tuple)
    return [len(rows),a,b,b-a]
`,
};
export const advancedSolutions: Record<string, string> = {
  loss: `
def solve(c):
    w=b=0
    for x,y in c["rows"]:
        delta=c['eta']*(y-w*x-b)
        w+=x*delta
        b+=delta
    return [w,b]
`,
  autodiff: `
def solve(c):
    x,v=c['x'],c['v']
    f=d=0
    for k,i,j in c['terms']:
        f+=k*x[i]*x[j]
        d+=k*(x[i]*v[j]+v[i]*x[j])
    return [f,d]
`,
  mlp: `
import math
def solve(c):
    x,y=c['x']
    dx=dy=0
    for a,b,h,w in c['units']:
        d=w*(1-math.tanh(x*a+y*b+h)**2)
        dx+=a*d
        dy+=b*d
    return [dx,dy]
`,
  bigram: `
def solve(c):
    train=c['train'].split()
    after=[y for x,y in zip(train,train[1:]) if x==c['context']]
    a=c['alpha'] if after else 0
    return [(1-a)*train.count(w)/len(train)+a*after.count(w)/max(1,len(after)) for w in c['vocab']]
`,
  attention: `
import math
def solve(c):
    pairs=list(zip(c['logits'],c['allowed']))
    m=max((x for x,a in pairs if a),default=0)
    vals=[math.exp(x-m) if a else 0 for x,a in pairs]
    return [x/(sum(vals) or 1) for x in vals]
`,
  decoder: `
import cmath
def solve(c):
    rows=[]
    for i,(x,y) in enumerate(c['keys']):
        z=complex(x,y)*cmath.exp(1j*(i+c['offset']))
        rows.append([z.real,z.imag])
    return rows
`,
  research: `
import itertools
def solve(c):
    d=[y-x for x,y in zip(c['baseline'],c['trial'])]
    count=sum(abs(sum(a*b for a,b in zip(d,signs)))>=abs(sum(d)) for signs in itertools.product([-1,1],repeat=len(d)))
    return [sum(d)/len(d),count/2**len(d)]
`,
};
