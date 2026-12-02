"""Portrait coordinates, textile sampling and chest pattern shared by the Muse outfits."""
import math
import numpy as np


U = 700.0


SOLE = 1508.0


def world(p):
    p = np.asarray(p, dtype=float)
    return np.stack(((p[..., 0]-800)/U, p[..., 1]/U, (SOLE-p[..., 2])/U), axis=-1)


def portrait_points(p):
    return np.stack((p[..., 0]*U+800, p[..., 1]*U, SOLE-p[..., 2]*U), axis=-1)


def lin(code):
    v = np.array([int(code[i:i+2],16)/255 for i in (0,2,4)])
    return tuple(np.where(v<.04045,v/12.92,((v+.055)/1.055)**2.4))


def tile(sample):
    row=np.concatenate((sample,sample[:,::-1]),axis=1)
    return np.concatenate((row,row[::-1]),axis=0)


def textile(sample, tone):
    # Keep the fine fibers, without repeating the portrait's broad lighting gradient.
    patch=tile(sample)
    h,w=patch.shape[:2]
    freqs=np.fft.fftfreq(h)[:,None]**2+np.fft.rfftfreq(w)[None,:]**2
    kernel=np.exp(-2*math.pi**2*11**2*freqs)
    smooth=np.fft.irfft2(np.fft.rfft2(patch,axes=(0,1))*kernel[...,None],s=(h,w),axes=(0,1))
    return np.clip(tone+patch-smooth,0,255)


def ease(t):
    t=np.clip(t,0,1)
    return t*t*(3-2*t)


def sample_img(img,x,y):
    x=np.clip(x,0,img.shape[1]-1.001); y=np.clip(y,0,img.shape[0]-1.001)
    i=x.astype(int); j=y.astype(int)
    a=(x-i)[...,None]; b=(y-j)[...,None]
    return (img[j,i]*(1-a)+img[j,i+1]*a)*(1-b)+(img[j+1,i]*(1-a)+img[j+1,i+1]*a)*b


def section_value(ys,profile,column):
    # Monotone cubic interpolation keeps each measured section and avoids ridges
    # at the changes of slope along a stuffed paw, shoulder or belly.
    rows=profile[:,0]; values=profile[:,column]
    intervals=np.diff(rows); slopes=np.diff(values)/intervals
    prev=slopes[:-1]; following=slopes[1:]
    a=2*intervals[1:]+intervals[:-1]; b=intervals[1:]+2*intervals[:-1]
    tangent=np.zeros(len(values))
    tangent[0]=slopes[0];tangent[-1]=slopes[-1]
    np.divide((a+b)*prev*following,a*following+b*prev,out=tangent[1:-1],where=prev*following>0)
    clipped=np.clip(ys,rows[0],rows[-1])
    i=np.clip(np.searchsorted(rows,clipped)-1,0,len(intervals)-1)
    u=(clipped-rows[i])/intervals[i]
    blend=u*u*(3-2*u)
    return ((1-blend)*values[i]+blend*values[i+1]
            +intervals[i]*u*(1-u)*((1-u)*tangent[i]-u*tangent[i+1]))


body_profile=[(610,800,363,18,187),(635,800,376,15,212),(665,800,382,13,236),(722,800,395,11,260),
              (800,800,388,8,279),(895,800,375,2,292),(995,800,382,-5,308),
              (1115,800,394,-8,321),(1182,800,401,-4,314),(1205,800,397,-3,310)]


profile=np.array(body_profile)


def body_front(x,y):
    w,center,depth=[section_value(y,profile,k) for k in (2,3,4)]
    return center-depth*np.sqrt(np.maximum(.012,1-((x-800)/w)**2))
