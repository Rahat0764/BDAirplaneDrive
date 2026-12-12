"""Offline procedural cumulus and moon texture bake. Run at the repo root with NumPy, SciPy and Pillow."""
import numpy as np, io, base64
from PIL import Image
from scipy.ndimage import zoom, gaussian_filter as blur, map_coordinates
rng=np.random.default_rng(107)
n=768
Y,X=np.mgrid[:n,:n]
def noise(k):
    return zoom(rng.normal(size=(k,k)),n/k,order=1)
def save(rgb,alpha,name):
    im=Image.fromarray(np.uint8(np.clip(np.dstack((rgb,alpha)),0,255)))
    out=io.BytesIO()
    im.save(out,format='WEBP',quality=85,method=6)
    open('src/tide/'+name+'.ts','w').write("export default 'data:image/webp;base64,"+base64.b64encode(out.getvalue()).decode()+"'\n")
for j in range(3):
    depth=np.full((n,n),-450.)
    def puff(x,y,z,r,level):
        a,b=max(0,int(x-r)),max(0,int(y-r))
        c,d=min(n,int(x+r)+2),min(n,int(y+r)+2)
        if c<=a or d<=b:return
        u=r*r-(X[b:d,a:c]-x)**2-(Y[b:d,a:c]-y)**2
        depth[b:d,a:c]=np.maximum(depth[b:d,a:c],np.where(u>0,z+np.sqrt(np.maximum(0,u)),-450))
        if level:
            for _ in range(6):
                v=rng.normal(size=3);v=v/np.linalg.norm(v)*r*.81
                puff(x+v[0],y+v[1],z+v[2],r*rng.uniform(.31,.51),level-1)
    for i in range(14):
        f=i/13
        puff(380+((f-.5)*384 if not j else rng.uniform(-1,1)*(142-90*f)),(496-127*np.sin(f*np.pi) if not j else 562-365*f),rng.normal()*34,rng.uniform(72,117)*(1.34-.58*f if j else 1),3)
    def warp():return noise(26)*4+noise(75)*2+noise(176)*1.3+noise(395)*.7
    depth=map_coordinates(depth,[Y+warp(),X+warp()],order=1,mode='nearest')
    alpha=blur((depth>-280)*1.,1.55)*255*np.minimum(1,np.minimum.reduce([X,Y,n-X,n-Y])/32)
    h=np.maximum(-60,depth)+warp()*.48
    shade=0
    for k,w in [(1,.15),(4,.22),(15,.28),(48,.35)]:
        y,x=np.gradient(blur(h,k))
        shade+=w*(.6*x+.78*y+.12)/np.sqrt(1+x*x+y*y)
    occlusion=np.zeros_like(h)
    for k in (6,15,30,65,110,165):
        occlusion=np.maximum(occlusion,(np.roll(h,(k,int(k*.65)),axis=(0,1))-h-k*.55)/(k+18))
    light=np.clip(.58+shade*.66-occlusion*.25-(Y/n-.4)*.62,0,1)**1.35
    rgb=np.array([73,108,157])+light[:,:,None]*[195,158,98]
    save(rgb,alpha,'puff'+str(j))
r=np.hypot(X-384,Y-384)/375
v=222+noise(8)*15+noise(18)*12+noise(48)*9+noise(160)*8+noise(346)*7
save(v[:,:,None]*[1.08,1.01,.92],np.clip((1-r)*220,0,1)*255,'moon')
