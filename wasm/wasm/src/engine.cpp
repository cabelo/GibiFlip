// GibiFlip | Renderizador de leitura, C++17 e OpenGL ES 3.0 para WebGL 2.
#include "paper.hpp"
#include <emscripten/emscripten.h>
#include <emscripten/html5.h>
#include <GLES3/gl3.h>
#include <cstdio>
#include <array>

#define EXPORT extern "C" EMSCRIPTEN_KEEPALIVE
EXPORT int gf_page(int index,int count,int columns,int cover) {
    return gibi::pageStart(index,count,columns,cover!=0);
}
EXPORT int gf_fit(int w,int h,float aspect,int focus) {
    return gibi::fittedHeight(w,h,aspect,focus!=0);
}
EXPORT float gf_ease(float u,int drag) { return gibi::ease(u,drag!=0); }
EXPORT int gf_commit(float dx,float width,float ms,float progress) {
    return gibi::turnCommit(dx,width,ms,progress);
}
EXPORT float gf_drag(float dx,float width,int cols) {
    return std::clamp(dx/(std::max(1.f,width)*(cols==2?.92f:1.04f)),0.f,.999f);
}

// O navegador já decodificou as imagens. A textura vai do canvas de preparação
// ao WebGL sem copiar os pixels para a memória linear do programa.
EM_JS(int, upload_image, (), {
    try {
        const source=Module['sourceCanvas'];
        if(!source||!source.width||!source.height)return 0;
        GLctx.pixelStorei(GLctx.UNPACK_FLIP_Y_WEBGL,false);
        GLctx.pixelStorei(GLctx.UNPACK_PREMULTIPLY_ALPHA_WEBGL,false);
        GLctx.texImage2D(GLctx.TEXTURE_2D,0,GLctx.RGBA,GLctx.RGBA,GLctx.UNSIGNED_BYTE,source);
        return 1;
    } catch(err) {
        console.warn('GibiFlip: textura indisponível',err);
        return 0;
    }
});

namespace {
// Uma malha regular é atualizada apenas durante o movimento da folha.
constexpr int U=144,V=64;
constexpr int points=(U+1)*(V+1),elements=U*V*6;
struct Vertex {float x,y,z,nz,u,v;};
static_assert(points<65536);
std::array<Vertex,points> mesh;
std::array<GLushort,elements> indices;
GLuint program=0,vao=0,vbo=0,ibo=0,tex[2]={};
GLint action,layoutLoc,crease,padLoc;
int currentWidth=0,currentHeight=0,cols=2;
float pageHeight=1.3333f;
EMSCRIPTEN_WEBGL_CONTEXT_HANDLE context=0;

const char* vertexSource=R"GLSL(#version 300 es
precision highp float;
precision highp int;
layout(location=0) in vec4 surface;
layout(location=1) in vec2 uv;
uniform vec4 layoutData;  // páginas, altura/largura, sentido, instante
uniform vec2 paddingScale;
uniform int pass;
out vec2 st;
out vec2 material;
void main() {
    float columns=layoutData.x, aspect=layoutData.y, dir=layoutData.z;
    float z=0.;
    vec2 screen;
    if(pass==0){
        vec2 corners[4]=vec2[4](vec2(0.,0.),vec2(1.,0.),vec2(0.,1.),vec2(1.,1.));
        st=corners[gl_VertexID];
        material=vec2(0.,1.);
        screen=st;
    } else {
        z=surface.z;
        st=uv;
        material=surface.zw;
        float hinge=columns>1.5?.5:(dir>0.?0.:1.);
        screen=vec2(hinge+dir*surface.x/columns,surface.y/aspect);
    }
    // Perspectiva com a página em repouso alinhada ao retângulo do livro.
    float w=1.-z*.32;
    vec2 ndc=(screen-.5)*vec2(2.,-2.)/paddingScale;
    gl_Position=vec4(ndc, (.65-3.0*z)*w, w);
})GLSL";

const char* fragmentSource=R"GLSL(#version 300 es
precision highp float;
precision highp int;
in vec2 st;
in vec2 material;
uniform sampler2D currentPaper;
uniform sampler2D otherPaper;
uniform int pass;
uniform vec4 layoutData;
uniform vec4 foldLine; // normal à dobra, início do arco e raio
out vec4 color;

// Impede que a filtragem da textura atravesse a borda do papel.
vec3 paper(vec2 uv,bool next){
    return next ? texture(otherPaper,uv).rgb : texture(currentPaper,uv).rgb;
}
float spine(float x){
    float outer=min(x,1.-x);
    if(layoutData.x<1.5)
        return 1.-.085*exp(-outer*50.);
    float d=2.*abs(x-.5);
    return 1.-.23*exp(-d*41.)-.28*exp(-d*231.)-.080*exp(-outer*93.)+
           .032*exp(-pow(abs(d-.078)*25.,2.));
}

// Limita a penumbra à projeção da folha. A outra metade da página
// permanece iluminada quando o papel já cruzou a lombada.
vec3 shadeBelow(vec3 rgb,vec2 pos,float aspect){
    vec2 n=foldLine.xy;
    float d=dot(n,pos)-foldLine.z;
    float r=foldLine.w;
    vec2 reflected=pos-2.*n*(d-1.5707963*r);
    float outside=max(max(reflected.x-1.,d-.60*r),max(-reflected.y,reflected.y-aspect));
    float softness=.002+.84*r;
    float lobe=1.-smoothstep(-softness,softness,outside-.32*r);
    float contact=exp(-abs(d-.52*r)/(.002+1.28*r));
    float shadow=(.31*lobe+.41*contact)*min(1.,r*90.);
    return rgb*(vec3(1.)-shadow*vec3(.93,.97,1.));
}

void main(){
    float cols=layoutData.x,aspect=layoutData.y,dir=layoutData.z,t=layoutData.w;
    bool spread=cols>1.5;
    float hinge=spread?.5:(dir>0.?0.:1.);
    vec3 rgb;
    if(pass==0){
        float x=dir*(st.x-hinge)*cols;
        bool turning=t>0.;
        bool behind=turning && (x>=0.||!spread);
        rgb=paper(st,behind)*spine(st.x);
        if(turning)rgb=shadeBelow(rgb,vec2(x,st.y*aspect),aspect);
    } else {
        float height=material.x, nz=clamp(material.y,-1.,1.);
        bool back=nz<0.;
        vec2 coord=vec2(hinge+dir*st.x/cols,st.y);
        if(back&&spread)coord.x=1.-coord.x;
        if(back&&!spread) {
            // A página simples só deixa transparecer uma fração da tinta do verso.
            rgb=mix(vec3(.99,.956,.887),paper(coord,false),.135);
        } else {
            rgb=paper(coord,back);
        }
        float arc=sqrt(max(0.,1.-nz*nz));
        float spec=pow(max(0.,1.-abs(nz-.56)),8.);
        float shade=1.-.37*arc+height*.16;
        if(back)shade-=min(.055,height*.4);
        float binding=mix(spine(coord.x),1.,smoothstep(0.,.075,height));
        rgb=rgb*shade*binding+vec3(1.,.98,.90)*(.165*spec+.058*arc*arc);
        if(!back){
            float onPlane=1.-smoothstep(0.,.035,height);
            rgb=mix(rgb,shadeBelow(rgb,vec2(st.x,st.y*aspect),aspect),onPlane);
        }
        float rim=1.-smoothstep(0.,max(.0004,fwidth(st.x)*1.3),1.-st.x);
        rgb=mix(rgb,vec3(1.,.97,.88),rim*.70);
    }
    color=vec4(rgb,1.);
})GLSL";

GLuint makeShader(GLenum type,const char* src){
    GLuint s=glCreateShader(type);
    glShaderSource(s,1,&src,nullptr);glCompileShader(s);
    GLint ok;glGetShaderiv(s,GL_COMPILE_STATUS,&ok);
    if(!ok){
        char msg[1200]={};glGetShaderInfoLog(s,sizeof(msg),nullptr,msg);
        std::fprintf(stderr,"GibiFlip shader: %s\n",msg);glDeleteShader(s);return 0;
    }
    return s;
}
bool createPipeline(){
    GLuint a=makeShader(GL_VERTEX_SHADER,vertexSource),b=makeShader(GL_FRAGMENT_SHADER,fragmentSource);
    if(!a||!b)return false;
    program=glCreateProgram();
    glAttachShader(program,a);glAttachShader(program,b);glLinkProgram(program);
    glDeleteShader(a);glDeleteShader(b);
    GLint linked;glGetProgramiv(program,GL_LINK_STATUS,&linked);
    if(!linked){
        char msg[1200]={};glGetProgramInfoLog(program,sizeof(msg),nullptr,msg);
        std::fprintf(stderr,"GibiFlip link: %s\n",msg);return false;
    }
    glUseProgram(program);
    action=glGetUniformLocation(program,"pass");
    layoutLoc=glGetUniformLocation(program,"layoutData");
    crease=glGetUniformLocation(program,"foldLine");
    padLoc=glGetUniformLocation(program,"paddingScale");
    glUniform1i(glGetUniformLocation(program,"currentPaper"),0);
    glUniform1i(glGetUniformLocation(program,"otherPaper"),1);
    glGenTextures(2,tex);
    for(int i=0;i<2;i++){
        glActiveTexture(GL_TEXTURE0+i);
        glBindTexture(GL_TEXTURE_2D,tex[i]);
        glTexParameteri(GL_TEXTURE_2D,GL_TEXTURE_WRAP_S,GL_CLAMP_TO_EDGE);
        glTexParameteri(GL_TEXTURE_2D,GL_TEXTURE_WRAP_T,GL_CLAMP_TO_EDGE);
        glTexParameteri(GL_TEXTURE_2D,GL_TEXTURE_MIN_FILTER,GL_LINEAR);
        glTexParameteri(GL_TEXTURE_2D,GL_TEXTURE_MAG_FILTER,GL_LINEAR);
        const GLubyte blank[]={250,245,228,255};
        glTexImage2D(GL_TEXTURE_2D,0,GL_RGBA,1,1,0,GL_RGBA,GL_UNSIGNED_BYTE,blank);
    }
    int k=0;
    for(int j=0;j<V;j++)for(int i=0;i<U;i++){
        int a=j*(U+1)+i,b=a+U+1;
        for(auto index : {a,b,a+1,a+1,b,b+1})indices[k++]=GLushort(index);
    }
    glGenVertexArrays(1,&vao);glBindVertexArray(vao);
    glGenBuffers(1,&vbo);glBindBuffer(GL_ARRAY_BUFFER,vbo);
    glBufferData(GL_ARRAY_BUFFER,sizeof(mesh),nullptr,GL_DYNAMIC_DRAW);
    glGenBuffers(1,&ibo);glBindBuffer(GL_ELEMENT_ARRAY_BUFFER,ibo);
    glBufferData(GL_ELEMENT_ARRAY_BUFFER,sizeof(indices),indices.data(),GL_STATIC_DRAW);
    glEnableVertexAttribArray(0);glVertexAttribPointer(0,4,GL_FLOAT,GL_FALSE,sizeof(Vertex),nullptr);
    glEnableVertexAttribArray(1);glVertexAttribPointer(1,2,GL_FLOAT,GL_FALSE,sizeof(Vertex),reinterpret_cast<void*>(sizeof(float)*4));
    glDisable(GL_CULL_FACE);glEnable(GL_DEPTH_TEST);glDepthFunc(GL_LEQUAL);
    glClearColor(0.f,0.f,0.f,0.f);
    return glGetError()==GL_NO_ERROR;
}
} // namespace

EXPORT int gf_init() {
    EmscriptenWebGLContextAttributes a;
    emscripten_webgl_init_context_attributes(&a);
    a.alpha=true;a.depth=true;a.stencil=false;a.antialias=true;
    a.premultipliedAlpha=true;a.preserveDrawingBuffer=false;
    a.majorVersion=2;a.minorVersion=0;a.enableExtensionsByDefault=false;
    context=emscripten_webgl_create_context("#gpu",&a);
    if(context<=0){
        a.antialias=false;
        context=emscripten_webgl_create_context("#gpu",&a);
    }
    if(context<=0||emscripten_webgl_make_context_current(context)!=EMSCRIPTEN_RESULT_SUCCESS)return 0;
    if(!createPipeline())return 0;
    GLint maxTex=0,maxBuffer=0;
    glGetIntegerv(GL_MAX_TEXTURE_SIZE,&maxTex);
    glGetIntegerv(GL_MAX_RENDERBUFFER_SIZE,&maxBuffer);
    return std::min({maxTex,maxBuffer,8192});
}
EXPORT int gf_upload(int slot){
    if(slot<0||slot>1||!program)return 0;
    glActiveTexture(GL_TEXTURE0+slot);glBindTexture(GL_TEXTURE_2D,tex[slot]);
    if(!upload_image())return 0;
    return glGetError()==GL_NO_ERROR;
}
EXPORT void gf_size(int width,int height,int n,float aspect){
    currentWidth=width;currentHeight=height;
    cols=n==2?2:1;pageHeight=std::max(.1f,aspect);
}
EXPORT void gf_render(float progress,float corner,int direction){
    if(currentWidth<1||currentHeight<1)return;
    const float t=gibi::unit(progress);
    const gibi::Fold fold(t,corner,pageHeight);
    const int dir=direction<0?-1:1;
    glViewport(0,0,currentWidth,currentHeight);
    glClear(GL_COLOR_BUFFER_BIT|GL_DEPTH_BUFFER_BIT);
    glUseProgram(program);
    glUniform4f(layoutLoc,cols,pageHeight,dir,t);
    glUniform2f(padLoc,cols==2?1.16f:1.f,1.34f);
    glUniform4f(crease,fold.nx,fold.ny,fold.origin,fold.radius);
    glUniform1i(action,0);
    glBindVertexArray(vao);
    glDrawArrays(GL_TRIANGLE_STRIP,0,4);
    if(t<=0.f)return;
    for(int j=0;j<=V;j++){
        const float v=float(j)/V;
        for(int i=0;i<=U;i++){
            const float u=float(i)/U;
            auto p=fold.sample(u,v*pageHeight);
            mesh[j*(U+1)+i]={p.x,p.y,p.z,p.nz,u,v};
        }
    }
    glBindBuffer(GL_ARRAY_BUFFER,vbo);
    glBufferSubData(GL_ARRAY_BUFFER,0,sizeof(mesh),mesh.data());
    glUniform1i(action,1);
    glDrawElements(GL_TRIANGLES,elements,GL_UNSIGNED_SHORT,nullptr);
}

