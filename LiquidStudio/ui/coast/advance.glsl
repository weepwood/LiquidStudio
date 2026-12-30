// One 60 Hz finite-depth gravity wave step, staggered velocities on +x/+z
// faces. The bathymetry mask closes faces crossing the rocks. UV y goes offshore.
Pair advance(vec2 q) {
 vec2 dx=vec2(U.grid.x,0.0);
 vec2 dz=dx.yx;
 vec4 a=wave(q);
 vec4 l=wave(q-dx);
 vec4 r=wave(q+dx);
 vec4 s=wave(q-dz);
 vec4 n=wave(q+dz);
 vec4 t=terrain(q);
 vec4 depths=vec4(terrain(q+dx).r,terrain(q+dz).r,terrain(q-dx).r,terrain(q-dz).r);
 vec4 wet=smoothstep(vec4(0.01),vec4(0.18),depths)*smoothstep(0.01,0.18,t.r);
 vec2 w=q*12.0-vec2(6.0,1.5);
 vec2 v=U.pen.zw-U.pen.xy;
 float along=clamp(dot(w-U.pen.xy,v)/max(dot(v,v),0.00001),0.0,1.0);
 vec2 d=w-U.pen.xy-v*along;
 float radius=U.brush.x;
 float pen=U.brush.y*exp(-dot(d,d)/(radius*radius));
 // Flow enters from offshore in groups. Individual crests break against the shoal.
 float time=U.grid.y;
 float sea=U.bio.x;
 float swell=sin(3.1*w.y+time*3.25+0.5*sin(2.1*w.x+time*0.8));
 float edge=sin(1.5*w.x+time*0.7+3.2*t.b);
 float shoal=smoothstep(0.85,1.0,0.5+0.5*swell)*t.g;
 vec2 push=pen*(0.145*d/radius+U.brush.zw);
 float amp=sea*(0.7+0.3*edge);
 // Wind wave group incident on the shallow gravel bar. The bar, a local
 // change in depth, focuses the stress. No scripted pointer path.
 float phase=1.51*(w.y-2.05)+time*1.43-1.06-0.67*w.x+0.14*edge;
 float phaseCross=1.13*(w.y-1.42)+time*1.08+0.51*w.x+0.37*edge;
 float phaseSide=1.87*(w.y-2.72)+time*1.72-0.82*w.x-0.19*edge;
 float crest=exp(-17.0*(1.0-cos(phase)));
 float crestCross=exp(-22.0*(1.0-cos(phaseCross)));
 float crestSide=exp(-26.0*(1.0-cos(phaseSide)));
 float group=0.62*crest+0.25*crestCross+0.13*crestSide;
 float shoaling=smoothstep(0.25,0.72,t.r)*(1.0-smoothstep(0.86,1.0,t.r));
 float roller=sea*t.a*group*(0.55+0.27*edge+0.18*sin(11.0*w.x-4.0*time))*(0.72+0.62*shoaling);
 float accel=roller*(1.1-t.r);
 vec2 inlet=vec2(0.021,-0.061)*accel+vec2(0.002*edge,-0.02*swell)*amp*exp(-abs(w.y-6.5)*2.0);
 vec4 grad=vec4(r.x,n.x,a.x,a.x)-vec4(a.x,a.x,l.x,s.x);
 vec4 vel=vec4(a.yz,l.y,s.z)*0.979-grad*5.232;
 // Apply the external impulse to outgoing faces. Neighbour cells use this
 // same flux on the next tick. Velocity divergence itself conserves volume.
 vec4 flux=vel*wet*(depths+vec4(t.r))*0.079;
 float div=flux.x+flux.y-flux.z-flux.w;
 vec2 e=min(q,vec2(1.0)-q);
 float damp=mix(0.58,1.0,smoothstep(0.0,0.056,min(e.x,e.y)));
 float h=clamp((a.x-0.533333*div)*0.994,-0.069,0.069)*damp;
 vec2 flow=clamp(vel.xy*wet.xy*damp+(push+inlet)*wet.xy,vec2(-0.65),vec2(0.65));
 // Transport active light, refractory fraction and local sub-cell displacement.
 vec2 drift=vec2(sin(3.1*w.y+time*0.42)+edge,-0.65+cos(w.x*2.3+time*0.31))*0.042*sea;
 vec2 transport=(flow+vec2(l.y,s.z))*0.53+drift;
 vec4 b=life(q-transport*(1.0/720.0));
 float shear=length(vec2(r.z-l.z,n.y-s.y));
 float shock=abs(div)*3.5+0.15*shear+abs(h-a.x)*4.0;
 float sensitivity=U.bio.y;
 float energy=0.92*pen+0.053*amp*shoal+shock+0.27*accel;
 float fire=smoothstep(0.035,0.36,energy*sensitivity);
 float sparks=U.brush.y*exp(-dot(d,d)/(radius*radius*3.5));
 fire=max(fire,0.28*sparks*sensitivity);
 float excite=fire*(1.0-b.y*0.91);
 float lit=b.x*U.bio.z;
 lit=clamp(lit+(1.0-lit)*excite*0.82,0.0,1.0);
 float spent=clamp(0.987*b.y+0.066*excite,0.0,1.0);
 vec2 shift=clamp(b.zw*0.981+0.016667*transport,vec2(-0.21),vec2(0.21));
 float fluid=smoothstep(0.01,0.16,t.r);
 return Pair(vec4(h,flow,shock)*fluid,vec4(lit,spent,shift)*fluid*damp,track(q));
}
