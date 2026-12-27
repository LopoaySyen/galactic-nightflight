// Freestanding C++17. Geometry only, no DOM, renderer, heap or libc.
// G=c=M=1. See lib/physics/kerr.ts for the independent reference solver.
extern "C" {
__attribute__((import_module("math"),import_name("atan2"))) double angle(double, double);
__attribute__((import_module("math"),import_name("cos"))) double cosine(double);
__attribute__((import_module("math"),import_name("sin"))) double sine(double);
}

namespace {
constexpr double pi=3.14159265358979323846;
inline double root(double x){return __builtin_sqrt(x);}
inline double absval(double x){return __builtin_fabs(x);}
inline double min(double a,double b){return a<b?a:b;}
inline double max(double a,double b){return a>b?a:b;}
inline double sign(double a){return (a>0)-(a<0);}
struct Vec {
  double x,y,z;
  Vec operator+(Vec b)const{return {x+b.x,y+b.y,z+b.z};}
  Vec operator*(double n)const{return {x*n,y*n,z*n};}
  double dot(Vec b)const{return x*b.x+y*b.y+z*b.z;}
  Vec unit()const{return *this*(1/root(dot(*this)));}
};
struct Hit {float radius, phi, shift;};
struct Record {float x,y,z; Hit hits[3];};
constexpr int capacity=8192;
Record pixels[capacity];
struct Position {
  Vec eye, forward, right, up;
} camera;

struct State {
  double u,du,z,dz;
  State offset(State k,double h) const {
    return {u+h*k.u,du+h*k.du,z+h*k.z,dz+h*k.dz};
  }
};
inline double cubic(double p,double q,double a,double b,double t){
  return p+(q-p)*t+t*(1-t)*((a+p-q)*(1-t)+(q-p-b)*t);
}

struct Orbit {
  double spin, L, invB, C, K, U, Z, A, D, R, w;
  Orbit(double a,double l,double Q,double B):spin(a),L(l),invB(1/B){
    double c=a*a-l*l-Q;
    double den=invB*invB;
    C=c*den; K=3*((l-a)*(l-a)+Q)*den; U=2*a*a*Q*den; Z=2*a*a*den;
    double s=root(max(0,c*c+4*a*a*Q));
    D=c>0 ? 2*a*a*Q/max(1e-30,s+c) : (s-c)*.5;
    A=Q>0?Q/D:0;
    R=D+a*a*A;
    w=absval(l)/root(max(1e-30,R));
  }
  double phase(State y)const{
    if (A<=0 || L==0) return 0;
    return sign(L)*angle(-y.dz,w*y.z*invB*root(D+spin*spin*y.z*y.z));
  }
  State slope(State p)const{
    return {p.du,p.u*(C+p.u*(K-U*p.u)),p.dz,p.z*(C-Z*p.z*p.z)};
  }
  double azimuth(State p)const{
    double inv=1/max(1e-14,1-p.z*p.z), aa=spin*spin;
    double polar=A>0?-L*aa*min(1,max(0,(A-p.z*p.z)*inv))/(R+root(R*(D+aa*p.z*p.z))):-L*inv;
    return (polar-spin*p.u*(2-spin*L*p.u)/max(1e-12,1-p.u*(2-aa*p.u)))*invB;
  }
  void advance(State& p,double& phi,double h)const{
    State a=slope(p),q=p.offset(a,h*.5),b=slope(q);
    State r=p.offset(b,h*.5),c=slope(r),s=p.offset(c,h),d=slope(s);
    phi+=h/6*(azimuth(p)+2*azimuth(q)+2*azimuth(r)+azimuth(s));
    State step={a.u+2*(b.u+c.u)+d.u,a.du+2*(b.du+c.du)+d.du,
                a.z+2*(b.z+c.z)+d.z,a.dz+2*(b.dz+c.dz)+d.dz};
    State next=p.offset(step,h/6);
    if(L==0 && A>0 && p.dz*next.dz<0)phi+=pi;
    p=next;
  }
};

struct CameraFrame {
  Vec radial,theta,east;
  double a,r,z,s,phi,lapse,drag,scaleL,scaleP,scaleU,capture,escape;
  CameraFrame(Vec eye,double spin):a(spin) {
    r=root(eye.dot(eye)); radial=eye*(1/r); z=radial.z;
    double xy=root(eye.x*eye.x+eye.y*eye.y);
    s=max(1e-6,xy/r); phi=angle(eye.y,eye.x);
    double x=xy>0?eye.x/xy:1,y=xy>0?eye.y/xy:0;
    theta={z*x,z*y,-s};east={-y,x,0};
    double delta=r*r-2*r+a*a,sigma=r*r+a*a*z*z;
    double A=(r*r+a*a)*(r*r+a*a)-a*a*delta*s*s;
    lapse=root(sigma*delta/A);drag=2*a*r/A;
    scaleL=-root(A/sigma)*s;scaleP=-root(sigma);scaleU=-root(delta*sigma)/(r*r);
    capture=.999/(1+root(1-a*a));escape=1/max(2000,2*r);
  }
  void trace(Vec direction,double inner,bool disc,Record& out)const {
    out={};
    double raw=scaleL*direction.dot(east),E=lapse+drag*raw,L=raw/E;
    double pt=scaleP*direction.dot(theta)/E,Q=pt*pt+z*z*(L*L/(s*s)-a*a);
    double B=root(max(.01,Q+L*L+a*a));
    Orbit o(a,L,Q,B);
    State p={1/r,scaleU*direction.dot(radial)/(E*B),z,s*pt/B};
    double az=phi+o.phase(p);
    int hits=0;
    for(int i=0;i<720;i++){
      if(p.u>=capture)return;
      if(p.u<escape && p.du<0){
        double phiFar=az-o.phase(p),sx=sine(phiFar),cx=cosine(phiFar);
        double st=root(max(1e-12,1-p.z*p.z)),dxy=-p.du*st-p.z*p.dz*p.u/st;
        double dphi=-(L/(st*st)+a*p.u*(2-a*L*p.u)/(1-p.u*(2-a*a*p.u)))/B;
        Vec ray={dxy*cx-st*p.u*dphi*sx,dxy*sx+st*p.u*dphi*cx,p.dz*p.u-p.z*p.du};
        ray=ray.unit();out.x=ray.x;out.y=ray.y;out.z=ray.z;return;
      }
      double h=min(p.u>.18?.025:.065,.16*max(p.u,.0003)/max(absval(p.du),1e-10));
      State old=p;double prev=az;
      o.advance(p,az,h);
      if(disc && old.z*p.z<=0 && old.z!=0 && hits<3){
        double f=old.z/(old.z-p.z);
        f=min(1,max(0,f-cubic(old.z,p.z,h*old.dz,h*p.dz,f)/(p.z-old.z)));
        double u=cubic(old.u,p.u,h*old.du,h*p.du,f);
        if(u>1./80 && u<1/inner){
          double R=1/u,r32=R*root(R);
          double g=r32*root(1-3*u+2*a/r32)/(E*(r32+a-L));
          double phase=cubic(prev,az,h*o.azimuth(old),h*o.azimuth(p),f)+sign(L)*sign(p.z-old.z)*pi*.5;
          out.hits[hits++]={float(R),float(phase),float(g)};
          if(R<=44)return;
        }
      }
    }
  }
};
}

extern "C" {
Position* cameraData(){return &camera;}
Record* rayData(){return pixels;}
// The caller supplies the three basis vectors with the two field tangents
// pre-multiplied into right/up. Batches let the worker cancel stale views.
int traceBlock(int start,int count,int width,int height,double spin,double inner,int disc){
  if(count>capacity || count<=0 || width<=0 || height<=0)return 0;
  CameraFrame frame(camera.eye,spin);
  for(int i=0;i<count;i++){
    int index=start+i;
    double x=(2.*(index%width)+1)/width-1, y=1-(2.*(index/width)+1)/height;
    Vec ray=camera.forward+camera.right*x+camera.up*y;
    frame.trace(ray.unit(),inner,disc,pixels[i]);
  }
  return count;
}
}
